/**
 * Отправка push на iPhone через APNs — напрямую, без Firebase.
 *
 * Приложение на iPhone отдаёт токен APNs (expo-notifications,
 * getDevicePushTokenAsync), а FCM такой токен не принимает. Поэтому iPhone
 * получает push отсюда, Android — через FCM.
 *
 * Секреты Edge Functions (вносит владелец аккаунта Apple, не Claude):
 *   APNS_KEY_P8    — содержимое файла AuthKey_XXXX.p8 (ключ APNs)
 *   APNS_KEY_ID    — Key ID этого ключа
 *   APPLE_TEAM_ID  — Team ID
 *   APNS_TOPIC     — bundle id приложения, по умолчанию com.fourstar.esla
 * Нет секретов — push на iPhone просто не уходит, остальное работает.
 *
 * Среда. Сборки из TestFlight и App Store получают push через рабочий
 * сервер Apple, сборки из Xcode — через тестовый. Токен от одной среды
 * другая отвергает с BadDeviceToken, поэтому при этом ответе пробуем вторую
 * и только потом считаем токен мёртвым.
 */

const PRODUCTION = 'https://api.push.apple.com';
const SANDBOX = 'https://api.sandbox.push.apple.com';
/** Apple просит обновлять токен не чаще раза в 20 минут и не реже раза в час. */
const JWT_TTL_MS = 40 * 60 * 1000;

type Config = { key: string; keyId: string; teamId: string; topic: string };

let jwtCache: { value: string; until: number } | null = null;

function config(): Config | null {
  const key = Deno.env.get('APNS_KEY_P8') ?? '';
  const keyId = Deno.env.get('APNS_KEY_ID') ?? '';
  const teamId = Deno.env.get('APPLE_TEAM_ID') ?? '';
  const topic = Deno.env.get('APNS_TOPIC') ?? 'com.fourstar.esla';
  if (!key || !keyId || !teamId) return null;
  return { key, keyId, teamId, topic };
}

/** Настроен ли APNs вообще — чтобы не трогать токены iPhone без нужды. */
export function apnsConfigured(): boolean {
  return config() !== null;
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

/** Токен провайдера: JWT ES256, подписанный ключом APNs. */
async function providerToken(cfg: Config): Promise<string | null> {
  if (jwtCache && jwtCache.until > Date.now()) return jwtCache.value;
  try {
    const unsigned = [
      encodeJson({ alg: 'ES256', kid: cfg.keyId }),
      encodeJson({ iss: cfg.teamId, iat: Math.floor(Date.now() / 1000) }),
    ].join('.');
    const key = await crypto.subtle.importKey(
      'pkcs8',
      pkcs8(cfg.key),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign'],
    );
    // WebCrypto отдаёт подпись как r||s — ровно то, что ждёт JWT ES256.
    const signature = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      new TextEncoder().encode(unsigned),
    );
    const value = `${unsigned}.${base64url(new Uint8Array(signature))}`;
    jwtCache = { value, until: Date.now() + JWT_TTL_MS };
    return value;
  } catch (error) {
    console.error('[esla] ключ APNs не подписывает', error);
    return null;
  }
}

export type ApnsMessage =
  | { type: 'alert'; title: string; body: string; data: Record<string, string> }
  /** Тихая побудка: на экране ничего, приложение просыпается в фоне. */
  | { type: 'background'; data: Record<string, string>; ttlSeconds: number };

type Outcome = 'sent' | 'gone' | 'failed';

async function sendOne(
  host: string,
  jwt: string,
  cfg: Config,
  device: string,
  message: ApnsMessage,
): Promise<{ status: number; reason: string }> {
  const alert = message.type === 'alert';
  const payload = alert
    ? { aps: { alert: { title: message.title, body: message.body }, sound: 'default' }, ...message.data }
    : { aps: { 'content-available': 1 }, ...message.data };
  const headers: Record<string, string> = {
    authorization: `bearer ${jwt}`,
    'apns-topic': cfg.topic,
    'apns-push-type': alert ? 'alert' : 'background',
    // Фоновые Apple принимает только с приоритетом 5.
    'apns-priority': alert ? '10' : '5',
  };
  if (!alert) {
    headers['apns-expiration'] = String(Math.floor(Date.now() / 1000) + message.ttlSeconds);
  }
  const response = await fetch(`${host}/3/device/${device}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (response.ok) return { status: 200, reason: '' };
  const text = await response.text();
  let reason = '';
  try {
    reason = (JSON.parse(text) as { reason?: string }).reason ?? '';
  } catch {
    reason = text.slice(0, 100);
  }
  return { status: response.status, reason };
}

async function deliver(cfg: Config, jwt: string, device: string, message: ApnsMessage): Promise<Outcome> {
  try {
    let result = await sendOne(PRODUCTION, jwt, cfg, device, message);
    if (result.status === 400 && result.reason === 'BadDeviceToken') {
      // Может быть токен сборки из Xcode — у неё тестовая среда.
      result = await sendOne(SANDBOX, jwt, cfg, device, message);
    }
    if (result.status === 200) return 'sent';
    if (result.status === 410 || result.reason === 'BadDeviceToken' || result.reason === 'Unregistered') {
      return 'gone';
    }
    console.warn('[esla] APNs не принял', result.status, result.reason);
    return 'failed';
  } catch (error) {
    console.warn('[esla] APNs недоступен', error);
    return 'failed';
  }
}

/**
 * Разослать на iPhone. Возвращает число доставленных; про мёртвые токены
 * сообщает через onGone.
 */
export async function sendApns(
  tokens: string[],
  message: ApnsMessage,
  onGone: (token: string) => Promise<void>,
): Promise<number> {
  if (tokens.length === 0) return 0;
  const cfg = config();
  if (!cfg) return 0;
  const jwt = await providerToken(cfg);
  if (!jwt) return 0;
  const outcomes = await Promise.all(tokens.map((device) => deliver(cfg, jwt, device, message)));
  let sent = 0;
  for (let i = 0; i < outcomes.length; i += 1) {
    if (outcomes[i] === 'sent') sent += 1;
    else if (outcomes[i] === 'gone') await onGone(tokens[i]).catch(() => {});
  }
  return sent;
}
