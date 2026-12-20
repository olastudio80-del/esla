// Демо: index.html?demo=1 показывает панель на выдуманных пациентах.
//
// ЗАЧЕМ. Посмотреть и показать клинике, как выглядит страница, без входа и
// без настоящих людей на экране. В этом режиме библиотека Supabase даже не
// загружается (см. app.js), так что запросов к серверу нет вовсе.
//
// Шесть пациентов закрывают все состояния карточки: опасный признак,
// неотмеченные за сутки приёмы, всё спокойно, повышенное напряжение, нет
// браслета, данных ещё нет. Порядок — как отдаёт сервер: сначала тревога,
// потом неотмеченные приёмы, потом по имени.
//
// doses_today и doses_taken — про сегодня, doses_missed — про последние
// 24 часа (пропущен либо просрочен больше чем на два часа), как на сервере.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Время «столько-то назад» в том же виде, в каком его отдаёт сервер. */
function ago(nowMs, ms) {
  return new Date(nowMs - ms).toISOString();
}

export function demoInfo() {
  return { clinic_name: 'Shifo Nur klinikasi', clinic_code: 'K7M2QX', patients: 6, waiting: 2 };
}

export function demoPatients(nowMs = Date.now()) {
  return [
    {
      link_id: 'demo-1',
      patient_name: 'Dilnoza Karimova',
      since: ago(nowMs, 40 * 24 * HOUR),
      seen_at: ago(nowMs, 18 * MINUTE),
      pulse: 112, pulse_at: ago(nowMs, 6 * MINUTE),
      sleep_min: 310, sleep_at: ago(nowMs, 9 * HOUR),
      steps_count: 640, steps_at: ago(nowMs, 25 * MINUTE),
      oxygen: 91, oxygen_at: ago(nowMs, 6 * MINUTE),
      stress: 'high', stress_at: ago(nowMs, 12 * MINUTE),
      doses_today: 3, doses_taken: 1, doses_missed: 0,
      alarm_symptoms: ['chest-pain', 'breathless'], alarm_at: ago(nowMs, 20 * MINUTE),
    },
    {
      link_id: 'demo-2',
      patient_name: 'Алишер Рустамов',
      since: ago(nowMs, 12 * 24 * HOUR),
      seen_at: ago(nowMs, 5 * HOUR),
      pulse: 78, pulse_at: ago(nowMs, 50 * MINUTE),
      sleep_min: 402, sleep_at: ago(nowMs, 8 * HOUR),
      steps_count: 2310, steps_at: ago(nowMs, 50 * MINUTE),
      oxygen: 97, oxygen_at: ago(nowMs, 3 * HOUR),
      stress: 'medium', stress_at: ago(nowMs, 3 * HOUR),
      // Не отмечены вчерашний вечерний приём и сегодняшний утренний; дневной
      // принят, вечерний ещё впереди. Поэтому «2 за сутки» при «1 из 3 сегодня».
      doses_today: 3, doses_taken: 1, doses_missed: 2,
      alarm_symptoms: null, alarm_at: null,
    },
    {
      link_id: 'demo-3',
      patient_name: 'Bahodir Toshmatov',
      since: ago(nowMs, 60 * 24 * HOUR),
      seen_at: ago(nowMs, 35 * MINUTE),
      pulse: 68, pulse_at: ago(nowMs, 15 * MINUTE),
      sleep_min: 455, sleep_at: ago(nowMs, 7 * HOUR),
      steps_count: 5240, steps_at: ago(nowMs, 15 * MINUTE),
      oxygen: 98, oxygen_at: ago(nowMs, 40 * MINUTE),
      stress: 'low', stress_at: ago(nowMs, 40 * MINUTE),
      doses_today: 3, doses_taken: 3, doses_missed: 0,
      alarm_symptoms: null, alarm_at: null,
    },
    {
      link_id: 'demo-4',
      patient_name: 'Malika Yusupova',
      since: ago(nowMs, 5 * 24 * HOUR),
      seen_at: ago(nowMs, 2 * HOUR),
      pulse: 96, pulse_at: ago(nowMs, 22 * MINUTE),
      sleep_min: 280, sleep_at: ago(nowMs, 10 * HOUR),
      steps_count: 1480, steps_at: ago(nowMs, 22 * MINUTE),
      oxygen: 96, oxygen_at: ago(nowMs, 22 * MINUTE),
      stress: 'high', stress_at: ago(nowMs, 22 * MINUTE),
      doses_today: 2, doses_taken: 2, doses_missed: 0,
      alarm_symptoms: null, alarm_at: null,
    },
    {
      // Браслета нет: приложение отмечает лекарства, а показателей нет.
      link_id: 'demo-5',
      patient_name: 'Зульфия Ахмедова',
      since: ago(nowMs, 20 * 24 * HOUR),
      seen_at: ago(nowMs, 1 * HOUR),
      pulse: null, pulse_at: null,
      sleep_min: null, sleep_at: null,
      steps_count: null, steps_at: null,
      oxygen: null, oxygen_at: null,
      stress: null, stress_at: null,
      doses_today: 2, doses_taken: 1, doses_missed: 0,
      alarm_symptoms: null, alarm_at: null,
    },
    {
      // Только что разрешил: приложение ещё ничего не прислало, имени нет.
      link_id: 'demo-6',
      patient_name: null,
      since: ago(nowMs, 4 * MINUTE),
      seen_at: null,
      pulse: null, pulse_at: null,
      sleep_min: null, sleep_at: null,
      steps_count: null, steps_at: null,
      oxygen: null, oxygen_at: null,
      stress: null, stress_at: null,
      doses_today: 0, doses_taken: 0, doses_missed: 0,
      alarm_symptoms: null, alarm_at: null,
    },
  ];
}

/**
 * Число от 0 до 1 по номеру пациента — всегда одно и то же для одного номера.
 * Не Math.random: на снимке и после обновления страницы пациент должен
 * остаться с теми же показателями, иначе демо «прыгает» на глазах.
 */
function chance(index, salt) {
  const x = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function between(index, salt, min, max) {
  return Math.round(min + chance(index, salt) * (max - min));
}

// Имя и фамилия одного рода и в одной письменности: «Otabek Турсунова» на
// экране читается как ошибка программы, а не как выдуманный пациент.
const MALE_NAMES = [
  'Alisher', 'Bahodir', 'Sardor', 'Otabek', 'Jasur', 'Rustam', 'Anvar', 'Ulugʻbek',
  'Shavkat', 'Farrux', 'Dilshod', 'Botir', 'Nodir', 'Sanjar', 'Akmal', 'Ravshan',
];
const FEMALE_NAMES = [
  'Dilnoza', 'Gulnora', 'Malika', 'Zuhra', 'Nodira', 'Feruza', 'Shahnoza', 'Madina',
  'Lola', 'Barno', 'Nigora', 'Saodat', 'Dilbar', 'Munira', 'Kamola', 'Zarina',
];
const SURNAMES = [
  'Karimov', 'Rustamov', 'Toshmatov', 'Yusupov', 'Aliyev', 'Nazarov', 'Ergashev', 'Hasanov',
  'Rahimov', 'Ismoilov', 'Qodirov', 'Tursunov', 'Mirzayev', 'Abdullayev', 'Sobirov', 'Umarov',
  'Normatov', 'Xolmatov', 'Saidov', 'Joʻrayev',
];

function demoName(index) {
  const female = index % 2 === 0;
  const firsts = female ? FEMALE_NAMES : MALE_NAMES;
  const half = Math.floor(index / 2);
  const first = firsts[(half * 7) % firsts.length];
  const last = SURNAMES[(half * 3 + Math.floor(half / firsts.length)) % SURNAMES.length];
  return `${first} ${last}${female ? 'a' : ''}`;
}

/**
 * Много пациентов — посмотреть, как страница держит сотни карточек.
 *
 * У каждого свои показатели, а не шесть одинаковых карточек по кругу: на
 * одинаковых не видно, читается ли панель, когда людей действительно много.
 * Доли состояний — как в жизни: тревога у одного, неотмеченные приёмы у
 * немногих, часть без браслета, кто-то давно не заходил. Порядок — как
 * отдаёт сервер: тревога, неотмеченные приёмы, остальные по имени.
 */
export function demoMany(count, nowMs = Date.now()) {
  const base = demoPatients(nowMs);
  const list = [];
  for (let i = 0; i < count; i += 1) {
    const name = demoName(i);
    if (i === 0) {
      list.push({ ...base[0], link_id: 'demo-many-0', patient_name: name });
      continue;
    }

    const roll = chance(i, 1);
    const missed = roll < 0.06 ? between(i, 2, 1, 3) : 0;
    // Сутки без захода в приложение: панель пишет «нет связи», а не «спокойно».
    const silent = roll >= 0.06 && roll < 0.1;
    const noBand = roll >= 0.1 && roll < 0.2;

    const today = between(i, 3, 1, 4);
    // Кто сутки не открывал приложение, сегодня ничего отметить не мог.
    const taken = silent
      ? 0
      : missed > 0
        ? Math.max(0, today - missed)
        : between(i, 4, Math.max(0, today - 1), today);
    const seenAgo = silent ? between(i, 5, 26, 70) * HOUR : between(i, 5, 2, 340) * MINUTE;
    const fresh = Math.min(seenAgo, between(i, 6, 3, 55) * MINUTE);
    const stressRoll = chance(i, 7);
    const stress = stressRoll < 0.6 ? 'low' : stressRoll < 0.9 ? 'medium' : 'high';
    const band = !noBand;

    list.push({
      link_id: `demo-many-${i}`,
      patient_name: name,
      since: ago(nowMs, between(i, 8, 1, 300) * 24 * HOUR),
      seen_at: ago(nowMs, seenAgo),
      pulse: band ? between(i, 9, 58, 92) : null,
      pulse_at: band ? ago(nowMs, silent ? seenAgo : fresh) : null,
      sleep_min: band ? between(i, 10, 320, 490) : null,
      sleep_at: band ? ago(nowMs, silent ? seenAgo : between(i, 11, 6, 11) * HOUR) : null,
      steps_count: band ? between(i, 12, 800, 9500) : null,
      steps_at: band ? ago(nowMs, silent ? seenAgo : fresh) : null,
      oxygen: band ? between(i, 13, 95, 99) : null,
      oxygen_at: band ? ago(nowMs, silent ? seenAgo : fresh) : null,
      stress: band ? stress : null,
      stress_at: band ? ago(nowMs, silent ? seenAgo : fresh) : null,
      doses_today: today,
      doses_taken: taken,
      doses_missed: missed,
      alarm_symptoms: null,
      alarm_at: null,
    });
  }

  const rank = (p) => (p.alarm_at ? 0 : p.doses_missed > 0 ? 1 : 2);
  return list.sort((x, y) => rank(x) - rank(y) || x.patient_name.localeCompare(y.patient_name));
}

const CLINIC_NAMES = [
  ['Shifo Nur klinikasi', 'private'],
  ['Городская поликлиника № 12', 'state'],
  ['Salomatlik markazi', 'private'],
  ['Семейная поликлиника № 4', 'state'],
  ['Oila shifokori klinikasi', 'private'],
  ['Kardiologiya markazi', 'state'],
  ['Nur Hayot klinikasi', 'private'],
  ['Районная больница, терапия', 'state'],
  ['Mehr Shifo klinikasi', 'private'],
  ['Поликлиника № 27', 'state'],
  ['Sogʻlom Avlod klinikasi', 'private'],
  ['Diabet markazi', 'state'],
];

/**
 * Много клиник — страница владельца, когда подключён не один десяток
 * пациентов, а целый город: ?demo=1&admin=1&clinics=12.
 */
export function demoClinicsMany(count) {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const list = [];
  for (let i = 0; i < count; i += 1) {
    const [name, kind] = CLINIC_NAMES[i % CLINIC_NAMES.length];
    const round = Math.floor(i / CLINIC_NAMES.length);
    let code = '';
    for (let k = 0; k < 6; k += 1) code += letters[between(i * 6 + k, 21, 0, letters.length - 1)];
    const domain = `klinika${i + 1}.example`;
    list.push({
      clinic_id: `demo-clinic-${i}`,
      name: round === 0 ? name : `${name} (${round + 1})`,
      kind,
      code,
      logins: [`registratura@${domain}`, ...(chance(i, 22) > 0.4 ? [`shifokor@${domain}`] : [])],
      waiting: chance(i, 23) > 0.7 ? [`hamshira@${domain}`] : [],
      patients: between(i, 24, 40, 1400),
      pending: between(i, 25, 0, 18),
    });
  }
  return list;
}
