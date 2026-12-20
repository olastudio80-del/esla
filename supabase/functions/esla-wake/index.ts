import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';

import { sendApns } from '../_shared/apns.ts';

/**
 * Тихий push «проснись» телефонам пациентов, у которых есть наблюдатели.
 *
 * Зовётся расписанием в базе каждые пять минут. Сообщение — только данные,
 * без заголовка и текста: на экране оно ничего не показывает, а приложение
 * по нему просыпается в фоне, отмечает просроченные приёмы и передаёт
 * свежее состояние наблюдателям.
 *
 * Отдельная функция, а не часть notify-relatives: та отправляет тревоги, и
 * ошибка в побудке не должна иметь возможности их сломать.
 *
 * Авторизации нет: вызов ничего не раскрывает, а от частых вызовов защищает
 * отметка времени в базе — адреса отдаются не чаще раза в четыре минуты.
 *
 * ВТОРОЙ ВХОД — «проверить сейчас». Наблюдатель присылает { patient } со своим
 * токеном входа, и телефон этого пациента будится вне очереди. Здесь
 * авторизация есть: кто просит и разрешил ли ему пациент смотреть, решает
 * база (esla_check_request), она же не даёт будить чаще раза в 20 секунд.
 */

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

/** Реже этого телефоны не будим, как бы часто ни звали. */
const WAKE_MIN_SECONDS = 240;
/** «Проверить сейчас»: не чаще раза в столько секунд на одного пациента. */
const CHECK_MIN_SECONDS = 20;

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

function serviceAccount(): ServiceAccount | null {
  const raw = Deno.env.get('FCM_SERVICE_ACCOUNT');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ServiceAccount;
    return parsed.project_id && parsed.client_email && parsed.private_key ? parsed : null;
  } catch {
    return null;
  }
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeJson(value: unknown): string {
  return base64url(new TextEncoder().encode(JSON.stringify(value)));
}

function pkcs8(pem: string): Uint8Array {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, '')
    .replace(/-----END PRIVATE KEY-----/, '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Токен доступа Google по сервисному ключу — тот же обмен, что в notify-relatives. */
async function accessToken(sa: ServiceAccount): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = [
    encodeJson({ alg: 'RS256', typ: 'JWT' }),
    encodeJson({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  ].join('.');
  try {
    const key = await crypto.subtle.importKey(
      'pkcs8',
      pkcs8(sa.private_key),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const signature = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      key,
      new TextEncoder().encode(unsigned),
    );
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${base64url(new Uint8Array(signature))}`,
      }),
    });
    const payload = (await response.json()) as { access_token?: string };
    return response.ok && payload.access_token ? payload.access_token : null;
  } catch (error) {
    console.error('[esla] побудка: токен Google не получен', error);
    return null;
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

type Db = ReturnType<typeof createClient>;

/**
 * Разбудить телефоны. data уходит как есть: приложение по ней решает, обычная
 * это побудка или срочная. Возвращает, скольким сообщение принято к доставке.
 */
async function wake(db: Db, tokens: string[], data: Record<string, string>, ttl: string): Promise<number | null> {
  const sa = serviceAccount();
  const access = sa ? await accessToken(sa) : null;
  if (!sa || !access) return null;

  const url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
  const sent = await Promise.all(
    tokens.map(async (device) => {
      const response = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token: device,
            data,
            // Высокий приоритет: обычный Android откладывает, пока телефон сам
            // не проснётся. Живёт недолго — опоздавшее сменит следующее.
            android: { priority: 'HIGH', ttl },
          },
        }),
      });
      if (response.ok) return true;
      const text = await response.text();
      // 404 и UNREGISTERED — мёртвый адрес: приложение удалили или переустановили.
      if (response.status === 404 || text.includes('UNREGISTERED')) {
        await db.rpc('esla_forget_push_device', { p_token: device });
      } else {
        console.warn('[esla] побудка не доставлена', response.status, text.slice(0, 200));
      }
      return false;
    }),
  );
  return sent.filter(Boolean).length;
}

/**
 * Разбудить и Android (FCM), и iPhone (APNs, тихий push). iPhone может
 * придержать тихий push или не доставить его вовсе, если человек смахнул
 * приложение из списка открытых, — это решает iOS, не мы.
 *
 * null — отправить было нечем: адреса есть, а ни один канал не настроен.
 */
async function wakeAll(
  db: Db,
  devices: { android: string[]; ios: string[] },
  data: Record<string, string>,
  ttlSeconds: number,
): Promise<number | null> {
  const [android, ios] = await Promise.all([
    devices.android.length ? wake(db, devices.android, data, `${ttlSeconds}s`) : Promise.resolve(0),
    sendApns(devices.ios, { type: 'background', data, ttlSeconds }, async (token) => {
      await db.rpc('esla_forget_push_device', { p_token: token });
    }),
  ]);
  if (android === null && ios === 0) return null;
  return (android ?? 0) + ios;
}

/** «Проверить сейчас» от наблюдателя. Кто он — по его токену входа. */
async function checkNow(req: Request, db: Db, patient: string): Promise<Response> {
  if (!/^[0-9a-f-]{36}$/i.test(patient)) return json({ status: 'failed' }, 400);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth, error: authError } = await db.auth.getUser(token);
  if (authError || !auth.user) return json({ status: 'failed' }, 401);

  const { data, error } = await db.rpc('esla_check_request', {
    p_observer: auth.user.id,
    p_patient: patient,
    p_min_seconds: CHECK_MIN_SECONDS,
  });
  if (error) {
    console.error('[esla] проверка сейчас: запрос не принят', error.message);
    return json({ status: 'failed' }, 500);
  }
  // tokens — Android, ios_tokens — iPhone (миграция 0026).
  const answer = (data ?? {}) as { status?: string; tokens?: string[]; ios_tokens?: string[] };
  if (answer.status === 'not-allowed') return json({ status: 'not-allowed' }, 403);
  const devices = { android: answer.tokens ?? [], ios: answer.ios_tokens ?? [] };
  if (answer.status !== 'ok' || devices.android.length + devices.ios.length === 0) {
    // throttled или no-device: адресов нет, будить некого.
    return json({ status: answer.status === 'throttled' ? 'throttled' : 'no-device' });
  }

  // now: '1' — срочная побудка: телефон обновит и место, если это разрешено.
  const sent = await wakeAll(db, devices, { kind: 'wake', now: '1' }, 60);
  if (sent === null) return json({ status: 'failed' }, 500);
  // Сколько телефонов у пациента, наружу не говорим: только дошло или нет.
  return json({ status: sent > 0 ? 'sent' : 'no-device' });
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  const db = createClient(SUPABASE_URL, SERVICE_KEY);
  const body = (await req.json().catch(() => ({}))) as { patient?: unknown };
  if (typeof body.patient === 'string') return checkNow(req, db, body.patient);

  const { data, error } = await db.rpc('esla_patient_wake_tokens', {
    p_min_seconds: WAKE_MIN_SECONDS,
  });
  if (error) {
    console.error('[esla] побудка: адреса не получены', error.message);
    return json({ ok: false }, 500);
  }
  // device_platform появился в миграции 0026; без него все адреса — Android.
  const rows = (data ?? []) as { device_token: string; device_platform?: string }[];
  const devices = {
    android: rows.filter((row) => row.device_platform !== 'ios').map((row) => row.device_token),
    ios: rows.filter((row) => row.device_platform === 'ios').map((row) => row.device_token),
  };
  if (devices.android.length + devices.ios.length === 0) return json({ ok: true });

  const sent = await wakeAll(db, devices, { kind: 'wake' }, 240);
  if (sent === null) return json({ ok: false }, 500);
  // Сколько телефонов разбужено, наружу не говорим.
  return json({ ok: true });
});
