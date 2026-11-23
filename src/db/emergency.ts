import { getDb, transact } from './index';

/**
 * Анкета для скорой помощи — то, чего нет в остальном приложении: группа
 * крови, перенесённые операции, кому звонить.
 *
 * Хронические болезни, аллергии и лекарства сюда не входят: человек уже
 * ведёт их в «Kasallik tarixi» и «Dorilar», и вторая копия разошлась бы с
 * первой — в карте для скорой оказалось бы лекарство, которое давно отменили.
 *
 * Анкета живёт только на телефоне и в облако не уходит. Её показывают
 * врачу с экрана или отдают PDF-файлом сами.
 */
export type EmergencyContact = { name: string; phone: string; relation: string };

export type EmergencyProfile = {
  /** Фамилия, имя, отчество — как в документах, а не как в приветствии. */
  fullName: string;
  /** 'YYYY-MM-DD' или пусто. */
  birthDate: string;
  /** 'I' | 'II' | 'III' | 'IV' или пусто — «не знаю». */
  bloodGroup: string;
  /** '+' | '-' или пусто. */
  rh: string;
  phone: string;
  operations: string;
  otherConditions: string;
  contact1: EmergencyContact;
  contact2: EmergencyContact;
  /** Лечащий врач или клиника. */
  doctor: string;
  notes: string;
};

const EMPTY_CONTACT: EmergencyContact = { name: '', phone: '', relation: '' };

export const EMPTY_EMERGENCY: EmergencyProfile = {
  fullName: '',
  birthDate: '',
  bloodGroup: '',
  rh: '',
  phone: '',
  operations: '',
  otherConditions: '',
  contact1: EMPTY_CONTACT,
  contact2: EMPTY_CONTACT,
  doctor: '',
  notes: '',
};

/** Плоский вид для таблицы «поле → значение». */
function flatten(profile: EmergencyProfile): Record<string, string> {
  return {
    fullName: profile.fullName,
    birthDate: profile.birthDate,
    bloodGroup: profile.bloodGroup,
    rh: profile.rh,
    phone: profile.phone,
    operations: profile.operations,
    otherConditions: profile.otherConditions,
    'contact1.name': profile.contact1.name,
    'contact1.phone': profile.contact1.phone,
    'contact1.relation': profile.contact1.relation,
    'contact2.name': profile.contact2.name,
    'contact2.phone': profile.contact2.phone,
    'contact2.relation': profile.contact2.relation,
    doctor: profile.doctor,
    notes: profile.notes,
  };
}

export async function getEmergencyProfile(): Promise<EmergencyProfile> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM emergency_profile',
  );
  const stored = new Map(rows.map((row) => [row.key, row.value]));
  const read = (key: string) => stored.get(key) ?? '';
  const contact = (prefix: string): EmergencyContact => ({
    name: read(`${prefix}.name`),
    phone: read(`${prefix}.phone`),
    relation: read(`${prefix}.relation`),
  });
  return {
    fullName: read('fullName'),
    birthDate: read('birthDate'),
    bloodGroup: read('bloodGroup'),
    rh: read('rh'),
    phone: read('phone'),
    operations: read('operations'),
    otherConditions: read('otherConditions'),
    contact1: contact('contact1'),
    contact2: contact('contact2'),
    doctor: read('doctor'),
    notes: read('notes'),
  };
}

export async function saveEmergencyProfile(profile: EmergencyProfile): Promise<void> {
  const db = await getDb();
  await transact(async () => {
    for (const [key, raw] of Object.entries(flatten(profile))) {
      const value = raw.trim();
      // Пустое поле — строки нет: «не заполнено» и «заполнено пустым» в
      // карте для скорой не должны отличаться.
      if (value) {
        await db.runAsync(
          'INSERT INTO emergency_profile (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
          [key, value],
        );
      } else {
        await db.runAsync('DELETE FROM emergency_profile WHERE key = ?', [key]);
      }
    }
  });
}

/** Заполнено ли в анкете хоть что-нибудь. */
export function emergencyFilled(profile: EmergencyProfile): boolean {
  return Object.values(flatten(profile)).some((value) => value.trim().length > 0);
}
