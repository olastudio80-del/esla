// Тексты сайта на русском и узбекском.
//
// Узбекский — латиница с ʻ (U+02BB) и ʼ (U+02BC), как в приложении: обычный
// апостроф ломает поиск и выглядит иначе в заголовочном шрифте.
// Единицы и подписи показателей повторяют src/i18n/*.ts, чтобы сотрудник и
// пациент называли одно и то же одними словами.

export const LANGS = ['ru', 'uz'];
export const DEFAULT_LANG = 'ru';

export const STRINGS = {
  ru: {
    pageTitle: 'esla — клиника',
    langName: 'Русский',
    langSwitch: 'Язык',

    loginTitle: 'Вход для клиники',
    loginHint: 'Войдите через Google с почтой клиники или введите почту и пароль, которые вам выдали.',
    googleSignIn: 'Войти через Google',
    googleOpening: 'Открываем Google…',
    loginOr: 'или почтой и паролем',
    email: 'Почта',
    password: 'Пароль',
    signIn: 'Войти',
    signingIn: 'Входим…',
    signOut: 'Выйти',
    errFill: 'Введите почту и пароль.',
    errBadLogin: 'Неверная почта или пароль.',
    errNotConfirmed: 'Этот вход ещё не включён. Напишите тем, кто выдал вам доступ.',
    errTooMany: 'Слишком много попыток. Подождите минуту и попробуйте снова.',
    errNetwork: 'Нет связи с сервером. Проверьте интернет и попробуйте снова.',
    errUnknown: 'Войти не получилось. Попробуйте ещё раз.',
    errGoogleOff:
      'Вход через Google ещё не включён. Войдите почтой и паролем или напишите тем, кто выдал вам доступ.',
    errGoogleCancelled: 'Вход через Google отменён. Попробуйте ещё раз.',
    errGoogleNoAccess:
      'Для этой почты Google вход не открыт. Напишите тем, кто выдал вам доступ.',
    errGoogleFailed:
      'Войти через Google не получилось. Попробуйте ещё раз. Если не выйдет — напишите тем, кто выдал вам доступ.',

    notClinicTitle: 'Этот вход не привязан к клинике',
    notClinicText:
      'Для этой почты клиника не найдена. Войдите с почтой клиники или передайте этот адрес тем, кто выдал вам доступ, — они привяжут его к клинике.',
    notClinicEmail: 'Вы вошли с почтой',
    notClinicRetry: 'Проверить ещё раз',

    adminTitle: 'Клиники',
    adminHint:
      'Здесь вы подключаете клиники. Сотрудник входит на этот сайт через Google с указанной почтой и видит только пациентов своей клиники.',
    adminNewTitle: 'Новая клиника',
    adminName: 'Название клиники',
    adminKind: 'Тип',
    adminKindPrivate: 'Частная',
    adminKindState: 'Государственная',
    adminEmail: 'Почта сотрудника (Google)',
    adminCreate: 'Создать клинику',
    adminBusy: 'Сохраняем…',
    adminCode: 'Код для пациентов',
    adminPatients: 'Пациентов: {n}',
    adminPending: 'Ждут разрешения: {n}',
    adminLogins: 'Кто может войти',
    adminWaiting: 'ещё не входил',
    adminNoLogins: 'Входов нет — пациентов этой клиники никто не видит.',
    adminAddEmail: 'Ещё одна почта',
    adminAddLogin: 'Добавить вход',
    adminRemove: 'Убрать',
    adminEmpty: 'Клиник пока нет. Создайте первую выше.',
    adminCreated: 'Клиника создана. Передайте ей код для пациентов.',
    adminAdded: 'Вход добавлен.',
    adminRemoved: 'Вход убран.',
    adminErrEmail: 'Проверьте почту: она должна быть вида name@example.com.',
    adminErrName: 'Введите название клиники.',
    adminErrTaken: 'Эта почта уже привязана к клинике. Одна почта — одна клиника.',
    adminErrNotOwner: 'Этот вход больше не владелец. Выйдите и войдите заново через Google.',
    adminErrGeneric: 'Не получилось сохранить. Проверьте интернет и попробуйте ещё раз.',
    adminErrDemo: 'Это демо: здесь ничего не сохраняется.',

    loading: 'Загружаем…',
    pageBroken: 'Страница загрузилась не полностью. Проверьте интернет и обновите её.',
    reload: 'Обновить страницу',

    patients: 'Пациенты',
    needAttention: 'Нужно внимание',
    statusOk: 'Всё спокойно',
    statusSilent: 'Больше суток не заходил в приложение',
    searchLabel: 'Поиск пациента по имени',
    searchPlaceholder: 'Поиск по имени',
    filterLabel: 'Показать пациентов',
    filterAll: 'Все',
    filterSilent: 'Нет связи',
    shownOf: 'Показано {shown} из {total}',
    nothingFound: 'Никого не нашлось',
    resetFilters: 'Показать всех',
    waiting: 'Ждут разрешения пациента',
    codeLabel: 'Код клиники',
    codeHint: 'Пациент вводит этот код в приложении esla: Настройки → Клиника.',

    updatedAt: 'Обновлено в {time}',
    refresh: 'Обновить',
    refreshing: 'Обновляем…',
    refreshFailed: 'Обновить не получилось. На экране данные на {time}.',
    loadFailed: 'Не удалось загрузить пациентов. Проверьте интернет и попробуйте ещё раз.',
    retry: 'Попробовать ещё раз',

    emptyTitle: 'Пациентов пока нет',
    emptyHint:
      'Дайте пациенту код клиники. Он введёт его в приложении esla и сам разрешит клинике видеть показатели.',

    noName: 'Без имени',
    alarmTitle: 'Опасный признак',
    otherSymptom: 'другой признак',
    // Счёт за последние 24 часа, а не за сегодня — в отличие от «Лекарства
    // сегодня» ниже. Слова «за сутки» из подписи убирать нельзя.
    missedDoses: 'Не отмечено за сутки: {n}',

    pulse: 'Пульс',
    bpm: 'уд/мин',
    oxygen: 'Кислород в крови',
    sleep: 'Сон',
    stress: 'Напряжение',
    stressNote: 'оценка браслета',
    stressLow: 'Спокойно',
    stressMedium: 'Умеренное',
    stressHigh: 'Повышенное',
    steps: 'Шаги',
    meds: 'Лекарства сегодня',
    // Короткие подписи для плиток: карточка узкая, полная — в подсказке.
    oxygenShort: 'Кислород',
    medsShort: 'Лекарства',
    pulseShort: 'Пульс',
    medsValue: '{taken} из {total}',
    medsNote: 'отмечено',
    noData: 'нет данных',

    justNow: 'только что',
    ago: '{ago} назад',
    minutesShort: 'мин',
    hoursShort: 'ч',
    daysShort: 'дн',
    seen: 'Последний раз в приложении',
    seenShort: 'в приложении',

    demoBadge: 'демо',
    demoNote: 'Демо: пациенты выдуманы, к серверу страница не обращается.',
    footNote:
      'Показатели браслета — не медицинские измерения. Клиника видит только то, что разрешил пациент.',
  },

  uz: {
    pageTitle: 'esla — klinika',
    langName: 'Oʻzbekcha',
    langSwitch: 'Til',

    loginTitle: 'Klinika uchun kirish',
    loginHint:
      'Klinika pochtasi bilan Google orqali kiring yoki sizga berilgan pochta va parolni kiriting.',
    googleSignIn: 'Google orqali kirish',
    googleOpening: 'Google ochilmoqda…',
    loginOr: 'yoki pochta va parol bilan',
    email: 'Pochta',
    password: 'Parol',
    signIn: 'Kirish',
    signingIn: 'Kirilmoqda…',
    signOut: 'Chiqish',
    errFill: 'Pochta va parolni kiriting.',
    errBadLogin: 'Pochta yoki parol notoʻgʻri.',
    errNotConfirmed: 'Bu kirish hali yoqilmagan. Sizga kirish bergan odamga yozing.',
    errTooMany: 'Urinishlar juda koʻp. Bir daqiqa kutib, qayta urinib koʻring.',
    errNetwork: 'Server bilan aloqa yoʻq. Internetni tekshirib, qayta urinib koʻring.',
    errUnknown: 'Kirib boʻlmadi. Qayta urinib koʻring.',
    errGoogleOff:
      'Google orqali kirish hali yoqilmagan. Pochta va parol bilan kiring yoki sizga kirish bergan odamga yozing.',
    errGoogleCancelled: 'Google orqali kirish bekor qilindi. Qayta urinib koʻring.',
    errGoogleNoAccess:
      'Bu Google pochtasi uchun kirish ochilmagan. Sizga kirish bergan odamga yozing.',
    errGoogleFailed:
      'Google orqali kirib boʻlmadi. Qayta urinib koʻring. Yana boʻlmasa, sizga kirish bergan odamga yozing.',

    notClinicTitle: 'Bu kirish klinikaga ulanmagan',
    notClinicText:
      'Bu pochta uchun klinika topilmadi. Klinika pochtasi bilan kiring yoki shu manzilni sizga kirish bergan odamga yuboring — u pochtani klinikaga ulaydi.',
    notClinicEmail: 'Siz kirgan pochta',
    notClinicRetry: 'Qayta tekshirish',

    adminTitle: 'Klinikalar',
    adminHint:
      'Bu yerda klinikalarni ulaysiz. Xodim shu saytga koʻrsatilgan pochta bilan Google orqali kiradi va faqat oʻz klinikasi bemorlarini koʻradi.',
    adminNewTitle: 'Yangi klinika',
    adminName: 'Klinika nomi',
    adminKind: 'Turi',
    adminKindPrivate: 'Xususiy',
    adminKindState: 'Davlat',
    adminEmail: 'Xodim pochtasi (Google)',
    adminCreate: 'Klinika yaratish',
    adminBusy: 'Saqlanmoqda…',
    adminCode: 'Bemorlar uchun kod',
    adminPatients: 'Bemorlar: {n}',
    adminPending: 'Ruxsat kutmoqda: {n}',
    adminLogins: 'Kim kira oladi',
    adminWaiting: 'hali kirmagan',
    adminNoLogins: 'Kirish yoʻq — bu klinika bemorlarini hech kim koʻrmaydi.',
    adminAddEmail: 'Yana bir pochta',
    adminAddLogin: 'Kirish qoʻshish',
    adminRemove: 'Olib tashlash',
    adminEmpty: 'Hali klinika yoʻq. Yuqorida birinchisini yarating.',
    adminCreated: 'Klinika yaratildi. Unga bemorlar uchun kodni bering.',
    adminAdded: 'Kirish qoʻshildi.',
    adminRemoved: 'Kirish olib tashlandi.',
    adminErrEmail: 'Pochtani tekshiring: name@example.com koʻrinishida boʻlishi kerak.',
    adminErrName: 'Klinika nomini kiriting.',
    adminErrTaken: 'Bu pochta allaqachon klinikaga ulangan. Bitta pochta — bitta klinika.',
    adminErrNotOwner: 'Bu kirish endi ega emas. Chiqib, Google orqali qayta kiring.',
    adminErrGeneric: 'Saqlab boʻlmadi. Internetni tekshirib, qayta urinib koʻring.',
    adminErrDemo: 'Bu demo: bu yerda hech narsa saqlanmaydi.',

    loading: 'Yuklanmoqda…',
    pageBroken: 'Sahifa toʻliq yuklanmadi. Internetni tekshirib, sahifani yangilang.',
    reload: 'Sahifani yangilash',

    patients: 'Bemorlar',
    needAttention: 'Eʼtibor kerak',
    statusOk: 'Hammasi joyida',
    statusSilent: 'Bir sutkadan beri ilovaga kirmadi',
    searchLabel: 'Bemorni ismi boʻyicha qidirish',
    searchPlaceholder: 'Ism boʻyicha qidirish',
    filterLabel: 'Bemorlarni koʻrsatish',
    filterAll: 'Hammasi',
    filterSilent: 'Aloqa yoʻq',
    shownOf: '{total} tadan {shown} tasi koʻrsatilmoqda',
    nothingFound: 'Hech kim topilmadi',
    resetFilters: 'Hammasini koʻrsatish',
    waiting: 'Bemor ruxsatini kutmoqda',
    codeLabel: 'Klinika kodi',
    codeHint: 'Bemor bu kodni esla ilovasiga kiritadi: Sozlamalar → Klinika.',

    updatedAt: 'Yangilangan vaqti: {time}',
    refresh: 'Yangilash',
    refreshing: 'Yangilanmoqda…',
    refreshFailed: 'Yangilab boʻlmadi. Ekrandagi maʼlumot — soat {time} holatiga.',
    loadFailed: 'Bemorlarni yuklab boʻlmadi. Internetni tekshirib, qayta urinib koʻring.',
    retry: 'Qayta urinish',

    emptyTitle: 'Hozircha bemorlar yoʻq',
    emptyHint:
      'Bemorga klinika kodini bering. U kodni esla ilovasiga kiritadi va koʻrsatkichlarni koʻrishga oʻzi ruxsat beradi.',

    noName: 'Ismsiz',
    alarmTitle: 'Xavfli belgi',
    otherSymptom: 'boshqa belgi',
    missedDoses: 'Soʻnggi 24 soatda belgilanmagan: {n}',

    pulse: 'Yurak urishi',
    bpm: 'zarba/daq',
    oxygen: 'Qondagi kislorod',
    sleep: 'Uyqu',
    stress: 'Zoʻriqish',
    stressNote: 'bilaguzuk bahosi',
    stressLow: 'Xotirjam',
    stressMedium: 'Oʻrtacha',
    stressHigh: 'Yuqori',
    steps: 'Qadamlar',
    meds: 'Bugungi dorilar',
    oxygenShort: 'Kislorod',
    medsShort: 'Dorilar',
    pulseShort: 'Puls',
    medsValue: '{taken} / {total}',
    medsNote: 'belgilangan',
    noData: 'maʼlumot yoʻq',

    justNow: 'hozir',
    ago: '{ago} oldin',
    minutesShort: 'daq',
    hoursShort: 's',
    daysShort: 'kun',
    seen: 'Ilovaga oxirgi kirgan vaqti',
    seenShort: 'ilovada',

    demoBadge: 'demo',
    demoNote: 'Demo: bemorlar oʻylab topilgan, sahifa serverga murojaat qilmaydi.',
    footNote:
      'Bilaguzuk koʻrsatkichlari tibbiy oʻlchov emas. Klinika faqat bemor ruxsat bergan maʼlumotni koʻradi.',
  },
};

// Копия подписей из src/data/symptoms.ts. Сервер отдаёт только идентификаторы:
// при добавлении симптома в приложении строку нужно добавить и сюда, иначе на
// карточке он будет назван «другой признак».
export const SYMPTOMS = {
  headache: { uz: 'Bosh ogʻrigʻi', ru: 'Головная боль' },
  dizziness: { uz: 'Bosh aylanishi', ru: 'Головокружение' },
  weakness: { uz: 'Holsizlik', ru: 'Слабость' },
  nausea: { uz: 'Koʻngil aynishi', ru: 'Тошнота' },
  stomach: { uz: 'Qorin ogʻrigʻi', ru: 'Боль в животе' },
  insomnia: { uz: 'Uyqusizlik', ru: 'Бессонница' },
  swelling: { uz: 'Shish', ru: 'Отёки' },
  rash: { uz: 'Toshma', ru: 'Сыпь' },
  palpitations: { uz: 'Yurak tez urishi', ru: 'Учащённое сердцебиение' },
  pressure: { uz: 'Qon bosimi koʻtarildi', ru: 'Повысилось давление' },
  'chest-pain': { uz: 'Koʻkrak qafasida ogʻriq', ru: 'Боль в груди' },
  breathless: { uz: 'Nafas qisishi', ru: 'Одышка, не хватает воздуха' },
  confusion: { uz: 'Hushim ogʻdi, chalkashlik', ru: 'Спутанность сознания' },
  bleeding: { uz: 'Qon ketishi', ru: 'Кровотечение' },
  speech: { uz: 'Gapirish qiyinlashdi', ru: 'Трудно говорить' },
  'weak-side': { uz: 'Qoʻl yoki oyoq kuchsizlandi', ru: 'Слабость в руке или ноге' },
};

/** Подставить значения в {скобки}. Значения — готовый текст, не разметка. */
export function fill(template, values) {
  return template.replace(/\{(\w+)\}/g, (whole, key) =>
    key in values ? String(values[key]) : whole,
  );
}
