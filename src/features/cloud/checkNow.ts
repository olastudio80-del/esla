import { supabase } from './client';

/**
 * «Проверить сейчас»: наблюдатель просит телефон пациента ответить вне
 * очереди и узнаёт, ответил ли тот.
 *
 * Обычная побудка идёт раз в пять минут. Когда близкий не может дозвониться,
 * это долго, а главное — по прежним цифрам на экране не понять, жив ли сам
 * телефон. Запрос будит телефон сразу, а отметка «ответил» отличает «всё
 * по-прежнему» от «телефон молчит».
 *
 * Ничего сверх обычного телефон при этом не отправляет: то же состояние и по
 * тому же согласию. Место обновляется, только если человек сам разрешил
 * передавать его в любом режиме.
 */

export type CheckRequest =
  /** Телефон разбужен (или будится по недавнему запросу) — ждём ответа. */
  | 'sent'
  /** У пациента нет телефона, которому можно написать. */
  | 'no-device'
  /** Нет сети, сервер не ответил или доступ закрыт. */
  | 'failed';

export async function requestCheckNow(patientId: string): Promise<CheckRequest> {
  if (!supabase) return 'failed';
  try {
    const { data, error } = await supabase.functions.invoke<{ status?: string }>('esla-wake', {
      body: { patient: patientId },
    });
    if (error) {
      console.warn('[esla] проверка сейчас: запрос не ушёл', error.message);
      return 'failed';
    }
    // «Недавно уже просили» — для человека то же, что «отправлено»: телефон в пути.
    if (data?.status === 'sent' || data?.status === 'throttled') return 'sent';
    if (data?.status === 'no-device') return 'no-device';
    return 'failed';
  } catch (error) {
    console.warn('[esla] проверка сейчас: запрос не ушёл', error);
    return 'failed';
  }
}

/** Когда телефон пациента отвечал в последний раз; null — не знаем или никогда. */
export async function lastSyncedAt(patientId: string): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.rpc('esla_check_status', { p_patient: patientId });
    if (error) return null;
    return typeof data === 'string' ? data : null;
  } catch {
    return null;
  }
}

/** Телефон пациента: «состояние только что передано». Неудача не страшна. */
export async function markSynced(): Promise<void> {
  if (!supabase) return;
  try {
    await supabase.rpc('esla_check_synced');
  } catch (error) {
    console.warn('[esla] отметка «передано» не поставлена', error);
  }
}
