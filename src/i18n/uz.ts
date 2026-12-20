/**
 * Узбекский — основной язык продукта. Формулировки взяты из презентации esla,
 * чтобы интерфейс совпадал с тем, что показывали на защите проекта.
 * Этот файл — источник правды по набору ключей, ru.ts обязан его повторять.
 */
export const uz = {
  // Общее
  appTagline: 'Sogʻliq uchun koʻmakchi',
  save: 'Saqlash',
  cancel: 'Bekor qilish',
  add: 'Qoʻshish',
  delete: 'Oʻchirish',
  edit: 'Oʻzgartirish',
  back: 'Orqaga',
  close: 'Yopish',
  retry: 'Qayta urinish',
  loading: 'Yuklanmoqda…',
  notSet: 'Belgilanmagan',

  welcomeTitle: 'esla ga xush kelibsiz',
  welcomeHint: 'Ilova kim uchun? Buni keyin sozlamalardan oʻzgartirish mumkin.',
  welcomeName: 'Ismingiz',
  welcomeNameHint: 'Salomlashuvda shunday chaqiramiz.',
  welcomeStart: 'Boshlash',
  // Не «добавьте детей»: близкие есть не у всех, а раздел видят все.
  inviteSection: 'Kim kuzatishi mumkin',
  inviteHide: 'Yashirish',
  inviteShow: 'Koʻrsatish',

  // Разделы
  tabStatus: 'Holat',
  tabCard: 'Karta',
  tabHome: 'Bosh ekran',
  tabMedicines: 'Dorilar',
  tabAssistant: 'Yordamchi',
  tabHistory: 'Tarix',
  tabFamily: 'Kuzatuv',

  // Главный экран
  greeting: 'Assalomu alaykum',
  doseNowCaption: 'Hozir dori vaqti',
  doseNextCaption: 'Keyingi dori',
  doseTaken: 'Ichdim',
  doseTakenAll: 'Hammasini ichdim',
  doseHistory: 'Dorilar qabuli',
  doseWeekSummary: '7 kunda {total} tadan {taken} tasi ichildi',
  doseDayEmpty: 'Bu kun uchun belgi yoʻq',
  takenAt: '{time} da ichildi',
  doseMissedCaption: 'Dori ichilmadi',
  doseSnooze: '10 daqiqadan keyin eslat',
  snoozeFailed: 'Eslatma qoʻyilmadi. Yana bosing',
  doseSkip: 'Oʻtkazib yuborish',
  todayDoses: 'Bugungi dorilar',
  noDosesToday: 'Bugunga dori belgilanmagan',
  allDosesDone: 'Bugungi barcha dorilar ichildi. Barakalla!',
  nextDoseAt: 'Keyingi dori {time} da',
  statusTaken: 'ichildi',
  statusWaiting: 'kutilmoqda',
  statusMissed: 'oʻtkazib yuborildi',
  talkToAssistant: 'Yordamchiga gapirish',
  braceletConnected: 'Bilaguzuk ulangan',
  braceletOff: 'Bilaguzuk ulanmagan',
  braceletNoData: 'Bilaguzuk: maʼlumot yoʻq',
  braceletHelpTitle: 'Bilaguzukdan yurak urishi va uyqu kelmayapti',
  braceletHelpOpen: 'Bilaguzukdan maʼlumot kelmayaptimi? Nima qilish kerak',
  weekAverage: '7 kunlik oʻrtacha: {value}',
  todayRange: 'Bugun: {min} dan {max} gacha',
  braceletHelpIntro:
    'esla’ga ruxsat berilgan, lekin oʻqiydigan maʼlumot hali yoʻq. esla maʼlumotni Health Connect’dan oladi, u yerga esa bilaguzuk ilovasi yuborishi kerak — koʻpincha bu oʻchirilgan boʻladi.',
  braceletHelpSamsung:
    'Samsung Health → Sozlamalar → Health Connect: yoqing va yurak urishi, uyqu, qadamlar, kislorodni belgilang.',
  braceletHelpXiaomi:
    'Xiaomi bilaguzuklari: Mi Fitness’da bulut bilan sinxronlashni yoqing, keyin «Profil»da Health Connect’ni toping, yoqing va hammasiga ruxsat bering. Mi Fitness uyqu va qadamlarni yuboradi, yurak urishini esa faqat mashq paytida. Uyqu bu yerda bilaguzuk bilan birinchi tundan keyin chiqadi.',
  braceletHelpOthers:
    'Zepp Life, Huawei Health va boshqalar: ilova sozlamalarida «Health Connect»ni topib, yuborishni yoqing.',
  braceletHelpAfter:
    'Keyin bilaguzuk ilovasini oching — u bilaguzukdan maʼlumot olsin — va «Yangilash»ni bosing. Arzon bilaguzuklar baʼzan maʼlumot yubora olmaydi — unda bu yerda faqat telefon qadamlari boʻladi.',
  braceletOpenHealthConnect: 'Health Connect’ni ochish',
  braceletSources: 'Maʼlumot manbai: {names}',
  // iPhone: maʼlumot «Health» («Здоровье») ilovasi orqali keladi, Health Connect yoʻq.
  braceletHelpIntroIos:
    'esla’ga ruxsat berilgan, lekin oʻqiydigan maʼlumot hali yoʻq. iPhone’da esla maʼlumotni «Health» («Здоровье») ilovasidan oladi, u yerga esa bilaguzuk ilovasi yuborishi kerak.',
  braceletHelpAppleWatch:
    'Apple Watch yurak urishini «Health»ga oʻzi yozadi. Uyqu ham boʻlishi uchun «Health»da «Uyqu» (Sleep) boʻlimini yoqing va soatni tunda taqing.',
  braceletHelpXiaomiIos:
    'Xiaomi bilaguzuklari: Mi Fitness’da «Profil»ni oching, «Health» (Apple Health) bilan ulanishni toping, yoqing va hamma maʼlumotga ruxsat bering. Uyqu bu yerda bilaguzuk bilan birinchi tundan keyin chiqadi.',
  braceletHelpOthersIos:
    'Zepp, Huawei Health va boshqalar: ilova sozlamalarida «Health» yoki Apple Health’ni topib, yuborishni yoqing.',
  braceletHelpAfterIos:
    'Keyin bilaguzuk ilovasini oching — u maʼlumot olsin — va «Yangilash»ni bosing. Baribir maʼlumot boʻlmasa: «Health» → profilingiz → «Ilovalar» (Apps) → esla — hammasiga ruxsat bering.',
  braceletOpenHealthApp: '«Health» ilovasini ochish',

  // Лекарства
  medicinesTitle: 'Mening dorilarim',
  addMedicine: 'Dori qoʻshish',
  addMedicineSubtitle: 'Shifokor retsepti boʻyicha',
  noMedicines: 'Hali dori qoʻshilmagan',
  noMedicinesHint: 'Retseptdagi dorilarni qoʻshing — ilova vaqtida eslatadi.',
  dosesFailed: 'Bugungi dorilar oʻqilmadi',
  dosesFailedHint:
    'Dorilaringiz joyida turibdi. Qayta urinib koʻring yoki «Dorilar» boʻlimini oching.',
  medicineName: 'Dori nomi',
  medicineNamePlaceholder: 'Masalan, Metformin',
  fromCatalog: 'Dorilar maʼlumotnomasidan',
  catalogEmpty: 'Bunday dori topilmadi — nomni oʻzingiz yozing',
  dosage: 'Miqdori',
  dosagePlaceholder: '500 mg',
  intakeTime: 'Qabul vaqti',
  addTime: 'Vaqt qoʻshish',
  mealRelation: 'Ovqatga nisbatan',
  withMeal: 'Ovqat bilan',
  timesPerDay: 'Kuniga necha mahal',
  timesOnce: '1 mahal',
  timesTwice: '2 mahal',
  timesThrice: '3 mahal',
  timesFour: '4 mahal',
  editMedicine: 'Dorini oʻzgartirish',
  editMedicineSubtitle: 'Vaqt, miqdor, muddat',
  afterMeal: 'Ovqatdan keyin',
  beforeMeal: 'Ovqatdan oldin',
  anyTime: 'Farqi yoʻq',
  courseLength: 'Davolanish muddati',
  courseDays: '{n} kun davomida',
  courseOngoing: 'Doimiy',
  perDay: 'kuniga {n} mahal',
  deleteMedicineConfirm: '{name} roʻyxatdan oʻchirilsinmi?',

  courseMonth: 'Bir oy',
  courseTwoMonths: 'Ikki oy',
  courseCustom: 'Oʻz muddatim',
  courseDaysInput: 'Necha kun',
  interactionsTitle: 'Dorilar birga mos keladimi',
  interactionDiscuss: 'Shifokor bilan muhokama qiling',
  interactionSerious: 'Shifokorga aytish kerak',
  interactionWatch: 'Eʼtibor bering',
  interactionPair: '{first} va {second}',
  interactionNotComplete:
    'Bu toʻliq tekshiruv emas. Hamma qoʻshiluvlar bu yerda yoʻq, va shifokor bu dorilarni ataylab, nazorat ostida buyurgan boʻlishi mumkin. Dorini oʻzingiz toʻxtatmang — avval shifokordan soʻrang.',
  interactionManualHint:
    'Qoʻlda yozilgan dorilar tekshirilmaydi: ularda taʼsir qiluvchi modda koʻrsatilmagan.',
  interactionNone: 'Maʼlum qoʻshiluvlar topilmadi',

  // Формы выпуска
  formTablet: 'tabletka',
  formCapsule: 'kapsula',
  formSyrup: 'sirop',
  formInjection: 'inʼyeksiya',
  formDrops: 'tomchi',
  formOintment: 'malham',
  formPowder: 'kukun',
  formSpray: 'spray',
  formSuppository: 'shamcha',
  formSuspension: 'suspenziya',
  formSolution: 'eritma',
  formOther: 'boshqa',
  formInhaler: 'inhalyator',
  formPatch: 'plastir',

  // Помощник
  assistantTitle: 'esla yordamchi',
  assistantSubtitle: 'Sunʼiy intellekt',
  assistantPlaceholder: 'Savolingizni yozing…',
  assistantWelcome:
    'Assalomu alaykum! Men esla yordamchisiman. Dorilaringiz haqida soʻrashingiz mumkin: nima uchun berilgan, qanday ichiladi, nojoʻya taʼsiri bormi.',
  assistantThinking: 'Oʻylayapman…',
  assistantListening: 'Tinglayapman…',
  assistantSpeak: 'Gapirish',
  assistantStop: 'Toʻxtatish',
  quickGood: 'Yoʻq, yaxshiman',
  quickBit: 'Ha, biroz',
  quickWhy: 'Bu dori nima uchun?',
  quickHow: 'Qanday ichish kerak?',
  assistantDisclaimer:
    'Yordamchi shifokor oʻrnini bosmaydi. Ahvolingiz yomonlashsa — shifokorga murojaat qiling.',
  assistantNeedsSetup: 'Yordamchi hozir sozlanmagan',
  assistantNeedsSetupHint:
    'Yordamchi ishlashi uchun sozlamalarda ulanishni yoqish kerak. Shunga qaramay dori eslatmalari ishlayveradi.',
  assistantOffline: 'Internet yoʻq — yordamchi javob bera olmaydi',

  // Опрос о самочувствии
  checkinTitle: 'Ahvolingiz',
  checkinStart: 'Ahvolni soʻrash',
  checkinQuestion: 'Bugun ahvolingiz qanday?',
  feelingGood: 'Yaxshi',
  feelingOk: 'Oʻrtacha',
  feelingBad: 'Yomon',
  symptomsQuestion: 'Nima bezovta qilmoqda?',
  symptomsNone: 'Hech narsa bezovta qilmaydi',
  severityQuestion: 'Qanchalik bezovta qilmoqda?',
  severityLow: 'Kuchsiz',
  severityHigh: 'Kuchli',
  noteQuestion: 'Yana nimani aytmoqchisiz?',
  notePlaceholder: 'Istasangiz yozing',
  skip: 'Oʻtkazib yuborish',
  checkinSaved: 'Yozib qoʻydim',
  dailyReport: 'Kunlik hisobot',
  aiStart: 'Sunʼiy intellekt bilan jonli suhbat',
  aiOpening: 'Assalomu alaykum! Bugun ahvolingiz qanday? Sogʻligʻingiz, dorilaringiz yoki koʻnglingizdagi gaplar haqida bemalol gaplashamiz.',
  aiConsentTitle: 'Sunʼiy intellekt bilan suhbat',
  aiConsentText:
    'Soʻzlaringiz va dorilaringiz roʻyxati (nomi, dozasi, qabul vaqti) matn koʻrinishida Anthropic kompaniyasining (AQSH) Claude sunʼiy intellektiga yuboriladi. U siz bilan suhbatlashadi, dorilar haqida gapirib beradi va shifokor uchun qayd yozadi. Ismingiz va bilaguzuk koʻrsatkichlari yuborilmaydi. Suhbat serverda saqlanmaydi. U shifokor emas: dori tayinlashni faqat shifokor oʻzgartiradi. Sozlamalarda rad etish mumkin.',
  aiAgree: 'Roziman',
  aiDecline: 'Yoʻq, tugmalar bilan javob beraman',
  aiThinking: 'Oʻylayapman…',
  aiAnswerPlaceholder: 'Javobingizni yozing',
  aiSend: 'Yuborish',
  aiFinish: 'Suhbatni tugatish',
  aiUseButtons: 'Tugmalar bilan javob berish',
  aiUnavailable: 'Sunʼiy intellekt hozir javob bermayapti',
  aiUnavailableHint: 'Ahvolingiz haqida tugmalar bilan javob bersangiz boʻladi — bu internetsiz ham ishlaydi.',
  aiLimit: 'Bugungi sunʼiy intellekt suhbatlari tugadi',
  aiSetting: 'Sunʼiy intellekt bilan suhbat',
  aiOn: 'Ruxsat berilgan',
  aiOff: 'Oʻchirilgan',
  reportNoComplaints: 'Shikoyat boʻlmadi',
  reportNoCheckin: 'Bu kuni ahvol soʻralmadi',
  reportDoses: 'Dorilar: {total} tadan {taken} tasi ichildi',
  checkinSavedHint: 'Bu yozuv kasallik tarixiga tushdi — shifokor koʻradi.',
  checkinAgain: 'Qaytadan soʻrash',
  lastCheckin: 'Oxirgi soʻrov',
  noCheckins: 'Hali ahvol soʻralmagan',
  alarmTitle: 'Darhol shifokorga murojaat qiling',
  alarmHint: 'Siz aytgan belgi kutishga yoʻl qoʻymaydi. Tez yordam chaqiring yoki yaqinlaringizga aytib, shifokorga boring.',
  callAmbulance: 'Tez yordam — {number}',
  alarmNoted: 'Yaqinlaringizga xabar berildi',
  voiceMode: 'Ovozli suhbat',
  voiceModeOff: 'Ovozli suhbat hozir ulanmagan',
  voiceModeOffHint: 'Ovozli suhbat uchun internet va sozlangan ulanish kerak. Shunga qaramay ahvolni savollar orqali yozib qoʻyish ishlaydi.',

  micDenied: 'Mikrofonga ruxsat berilmagan',
  micDeniedHint: 'Telefon sozlamalarida esla ilovasiga mikrofon ruxsatini bering. Savollarga tugmalar bilan ham javob berish mumkin — hammasi yoziladi.',
  openPhoneSettings: 'Telefon sozlamalarini ochish',
  voiceTap: 'Gapirish uchun bosing',
  voiceSpeaking: 'Aytyapman…',
  voiceNotUnderstood: 'Tushunmadim — tugmani bosing yoki qayta ayting',
  voiceOfflineReady: 'Internetsiz ishlaydi',
  voiceOnlineOnly: 'Internet kerak',
  voiceDownloadModel: 'Tilni telefonga yuklab olish',
  voiceDownloadHint: 'Til yuklab olinsa, ovoz internetsiz ham ishlaydi va gapirganingiz telefondan chiqmaydi.',
  voiceNotSupported: 'Bu telefonda ovozli javob ishlamaydi',
  voiceNotSupportedHint: 'Savollarga tugmalar bilan javob berish mumkin — hammasi yoziladi.',
  voiceHeard: 'Eshitdim: {text}',

  voiceCheck: 'Ovozni tekshirish',
  voiceCheckHint: 'Bu telefon nutqni qaysi tillarda tanishini koʻrsatadi.',
  voiceTestSay: 'Biror narsa ayting',
  voiceTestResult: 'Tanildi: {text}',
  voiceTestNothing: 'Hech narsa tanilmadi',
  voiceSupported: 'Qoʻllab-quvvatlanadi',
  voiceInstalled: 'Telefonga yuklangan',
  voiceAllLocales: 'Barcha tillar ({n})',
  voiceVoices: 'Ovozlar ({n})',
  voiceEngine: 'Tanish xizmati',

  // История болезни
  historyTitle: 'Kasallik tarixi',
  years: '{n} yosh',
  diagnoses: 'Tashxislar',
  addDiagnosis: 'Tashxis qoʻshish',
  analysesAndReports: 'Tahlillar va xulosalar',
  addDocument: 'Tahlil yoki xulosa qoʻshish',
  noDocuments: 'Hali hujjat qoʻshilmagan',
  docFromCamera: 'Suratga olish',
  docFromGallery: 'Galereyadan',
  docFromFiles: 'Fayldan',
  docName: 'Hujjat nomi',
  allergies: 'Allergiya',
  addAllergy: 'Allergiya qoʻshish',
  noAllergies: 'Allergiya qayd etilmagan',
  medicalCardTitle: 'Tibbiy karta',
  emCardHeading: 'Favqulodda tibbiy maʼlumotlar kartasi',
  emFormTitle: 'Tez yordam uchun anketa',
  emFormEdit: 'Anketani toʻldirish',
  emSaveFailed: 'Anketa saqlanmadi. Yana bosing',
  emPersonal: 'Shaxsiy maʼlumotlar',
  emFullName: 'F.I.Sh.',
  emBirthDate: 'Tugʻilgan sana',
  emPickDate: 'Sanani tanlash',
  emBloodGroup: 'Qon guruhi',
  emRh: 'Rh-faktor',
  emRhPlus: 'Musbat (+)',
  emRhMinus: 'Manfiy (−)',
  emUnknown: 'Bilmayman',
  emPhone: 'Telefon',
  emHistory: 'Tibbiy tarix',
  emChronic: 'Surunkali kasalliklar',
  emMedsNow: 'Qabul qilayotgan dorilar',
  emOperations: 'Operatsiyalar',
  emOther: 'Boshqa muhim holatlar',
  emContacts: 'Favqulodda aloqa',
  emContactN: '{n}-aloqa',
  emContactName: 'Ism',
  emRelation: 'Qarindoshlik',
  emExtra: 'Qoʻshimcha',
  emDoctor: 'Shifokor yoki klinika',
  emNotes: 'Muhim tibbiy izohlar',
  emNotFilled: 'koʻrsatilmagan',
  forDoctors: 'Shifokorlar uchun',
  shareAsPdf: 'PDF qilib yuborish',
  showCard: 'Tibbiy kartani koʻrsatish',
  cardEmpty: 'Kartada hali maʼlumot yoʻq',
  cardEmptyHint: 'Dorilar, tashxislar va allergiyani kiriting — ular shu yerda toʻplanadi.',
  emergencyTitle: 'Favqulodda holat',
  emergencyNote: 'Shifokorlar uchun tibbiy karta bir bosishda tayyorlanadi',
  prepareCard: 'Tibbiy kartani tayyorlash',
  cardReady: 'Tibbiy karta tayyor',
  cardShare: 'Shifokorga yuborish',
  emergencyContact: 'Favqulodda aloqa',

  // Родители
  familyTitle: 'Kuzatuv',
  familyEmpty: 'Hali hech kim qoʻshilmagan',
  familyEmptyHint:
    'Kuzatadigan kishingizni qoʻshsangiz, uning dori qabuli va ahvolini shu yerda koʻrib turasiz.',
  addRelative: 'Qoʻshish',
  inviteCode: 'Taklif kodi',
  inviteCodeHint: 'Bu kodni kuzatadigan kishingizning ilovasiga kirgizing',
  enterInviteCode: 'Taklif kodini kiriting',
  // Мы знаем только то, что кнопку не нажали. «Не принял» — обвинение,
  // которого мы проверить не можем; сервер здесь говорит так же.
  missedDoseAlert: '{name} {time} dagi dori qabulini belgilamadi',
  minutesPassed: '{n} daqiqa oʻtdi',
  callNow: 'Qoʻngʻiroq qilish',
  reminderSent: 'Eslatma yuborildi',
  heartRate: 'Yurak urishi',
  bpm: 'zarba/daq',
  sleep: 'Uyqu',
  steps: 'Qadamlar',
  daysShort: 'kun',
  hoursShort: 's',
  minutesShort: 'daq',
  todayMedsProgress: 'Bugungi dorilar',
  roleMe: 'Men',
  roleFather: 'Dadam',
  roleMother: 'Onam',
  roleRelative: 'Ismsiz',

  familyNeedsAccount: 'Kuzatish uchun ulanish kerak',
  familyNeedsAccountHint:
    'Kuzatuvchi dori qabulini koʻrishi uchun ikki telefon bitta hisob orqali bogʻlanadi. Bu qism hozir tayyorlanmoqda — dori eslatmalari esa allaqachon ishlayapti.',
  myData: 'Mening koʻrsatkichlarim',
  // Экран своих показателей. Это не живой пульс, а последнее, что передало
  // приложение браслета, — поэтому у каждого числа стоит его время.
  myDataHint:
    'Bu jonli oʻlchov emas — bilaguzuk ilovasi oxirgi marta yuborgan koʻrsatkichlar. Har birining yonida vaqti yozilgan.',
  // Оценка напряжения у самого человека: всегда «оценка браслета», а пока
  // своего ориентира нет — прямо так и сказано, без уровня.
  stressEstimate: 'Zoʻriqish — bilaguzuk bahosi',
  stressCollecting:
    'Hali erta: bilaguzuk odatdagi holatingizni bilib olishi uchun uni kamida {n} kun taqib yuring.',
  braceletNoDataYet: 'Bilaguzuk maʼlumot yubormadi',

  familyRoleQuestion: 'Bu telefon kimniki?',
  roleIAmPatient: 'Men dori ichaman',
  roleIAmRelative: 'Men boshqa kishini kuzataman',
  shareCodeTitle: 'Sizni kuzatadigan kishiga shu kodni ayting',
  // Код — приглашение, а не доступ: смотреть начнут после «Ruxsat beraman».
  shareCodeHint:
    'Kodni yaqiningiz oʻz ilovasiga kiritadi. Keyin shu yerda uning ismini koʻrib, ruxsat berasiz. Kod bir marta ishlaydi.',
  // Без «bugun»: код живёт сутки и переходит через полночь.
  codeExpires: 'Kod {time} gacha amal qiladi',
  newCode: 'Yangi kod olish',
  inviteCodeFailed: 'Kod olinmadi',
  inviteCodeFailedHint:
    'Internetni tekshirib, qayta urinib koʻring. Dori eslatmalari busiz ham ishlaydi.',
  enterCodeTitle: 'Kuzatadigan kishingizning kodini kiriting',
  codeWrong: 'Kod notoʻgʻri yoki muddati oʻtgan',
  linkDone: 'Bogʻlandi',
  unlink: 'Bogʻlanishni uzish',
  unlinkConfirm: '{name} bilan bogʻlanish uzilsinmi?',
  unlinkFailed: 'Bogʻlanish uzilmadi — qayta urinib koʻring',
  cloudOff: 'Ulanish sozlanmagan',
  cloudOffHint: 'Telefonlarni bogʻlash uchun internet va sozlangan ulanish kerak. Dori eslatmalari busiz ham ishlaydi.',
  noPatientData: 'Hali maʼlumot kelmadi',
  noPatientDataHint: 'U ilovani ochganda maʼlumot koʻrinadi.',
  alarmFromPatient: '{name} oʻzini yomon his qilyapti',
  alarmRecent: '{name} ahvolidan shikoyat qilgan edi',
  alarmRecentSeen: 'kuzatuvchilar koʻrdi',
  seen: 'Koʻrdim',
  seenFailed: 'Belgi saqlanmadi — internetni tekshiring',

  patientPhone: 'Telefon raqami',
  patientPhoneHint: 'Raqam faqat shu telefonda saqlanadi.',
  savePhone: 'Raqamni saqlash',
  missedToday: '{n} ta dori oʻtkazib yuborildi',
  takenToday: '{taken} / {total} ichildi',

  lastSeen: 'Oxirgi aloqa: {ago}',
  neverSeen: 'Hali aloqaga chiqmadi',

  // «Ноль» и «не смогли узнать» — разные ответы на вопрос, с которым
  // ребёнок открывает этот экран.
  statusChecking: 'Aloqa tekshirilmoqda…',
  statusUnknown: 'Hozir ahvolni bilib olmadik',
  statusOk: 'Hammasi joyida',
  timePassed: '{time} oʻtdi',
  statusOkDetail: 'Bugun {total} tadan {taken} tasi ichildi',
  statusNoDosesToday: 'Bugunga dori yoʻq',
  statusNextDose: 'Keyingi dori soat {time} da',
  statusSilent: 'Bir sutkadan beri aloqa yoʻq',
  statusSilentHint: 'Qoʻngʻiroq qilgan maʼqul',
  statusUnknownHint:
    'Bu — biror narsa yuz berdi degani emas: maʼlumotni oʻqib boʻlmadi. Internetni tekshirib, qayta urinib koʻring.',
  familyLost: 'Aloqa uzildi',
  familyLostHint: 'Ilova oldingi aloqani tiklay olmadi. Kodni qaytadan kiriting.',
  dosesUnknownHint: 'Dori qabulini oʻqib boʻlmadi. Bu dorilar ichilmagan degani emas.',
  codeNotChecked: 'Kodni tekshirib boʻlmadi',
  codeNotCheckedHint:
    'Gap kodda emas: ulanib boʻlmadi. Internetni tekshirib, qayta urinib koʻring — yangi kod soʻrash shart emas.',

  parentMedicines: '{name} dorilari',
  parentCard: '{name} kartasi',
  documentsStayOnPhone:
    'Tahlillar va shifokor xulosalari oʻsha kishining telefonida qoladi va bu yerga yuborilmaydi.',
  noParentSelected: 'Avval kuzatadigan kishingizni qoʻshing',
  recentWellbeing: 'Soʻnggi ahvol yozuvlari',

  // Браслет и Health Connect
  braceletTitle: 'Fitnes-bilaguzuk',
  braceletSubtitle: 'Yurak urishi, uyqu va faollik',
  braceletWorksWithout: 'Bilaguzuksiz ham ilova toʻliq ishlaydi',
  braceletWorksWithoutHint:
    'Eslatmalar telefonga bildirishnoma boʻlib keladi. Bilaguzuk ulangan boʻlsa — tebranib ham eslatadi.',
  healthConnectMissing: 'Health Connect oʻrnatilmagan',
  healthConnectMissingHint:
    'Bilaguzuk maʼlumotlarini oʻqish uchun Android’ning Health Connect ilovasi kerak. Uni Play Market’dan oʻrnatish mumkin.',
  healthConnectInstall: 'Play Market’da ochish',
  healthConnectConnect: 'Bilaguzukni ulash',
  healthConnectPermission: 'Maʼlumotlarga ruxsat berish',
  healthConnectNoData: 'Hozircha maʼlumot yoʻq',
  healthConnectNoDataHint:
    'Bilaguzuk ilovasi (Mi Fitness, Zepp, Samsung Health va boshqalar) maʼlumotni Health Connect’ga yuborishi kerak.',
  lastSynced: '{ago} oldin',
  justNow: 'hozir',
  checkNow: 'Hozir tekshirish',
  checkNowWaiting: 'Soʻrov yuborildi, telefon javobini kutyapmiz…',
  checkNowFresh: 'Telefon javob berdi — maʼlumot hozirgina yangilandi.',
  checkNowSilent: 'Telefon javob bermadi. U oʻchirilgan, internetsiz yoki batareya tejash rejimida uxlatilgan boʻlishi mumkin.',
  checkNowNoDevice: 'Bu odamning telefonida esla oʻrnatilgandan keyin ochilmagan — soʻraydigan telefon yoʻq.',
  checkNowFailed: 'Soʻrov ketmadi. Internetni tekshirib, yana urinib koʻring.',
  syncNow: 'Yangilash',

  // Кислород и оценка напряжения. Про напряжение — всегда спокойно и
  // всегда «оценка браслета»: это сравнение человека с ним самим, а не
  // диагноз и не тревога.
  oxygen: 'Qondagi kislorod',
  stress: 'Zoʻriqish',
  stressLow: 'Past',
  stressMedium: 'Oʻrtacha',
  stressHigh: 'Yuqori',
  stressNote:
    'Zoʻriqish — bilaguzuk bahosi, tashxis emas: yurak ritmi odamning oʻz odatdagi holati bilan solishtiriladi.',
  // «Mening koʻrsatkichlarim»: данных нет, потому что их не разрешали читать,
  // и «сейчас прочитать не вышло» — это не «данных пока нет».
  readingNotAllowed: 'Ilovaga buni oʻqishga ruxsat berilmagan',
  readingsCheckFailed: 'Hozir tekshirib boʻlmadi — avvalgi koʻrsatkichlar koʻrsatilmoqda.',
  braceletAddMore: 'Kislorod va zoʻriqishni ham oʻqish',
  braceletAddBackground: 'Ilova yopiq paytda ham oʻqish',
  braceletAddBackgroundHint:
    'Ruxsat bersangiz, bilaguzuk koʻrsatkichlari ilovani ochmasangiz ham yaqinlaringizga va klinikaga oʻzi yetib boradi — taxminan yarim soatda bir marta. Bermasangiz, ular ilovani ochganingizda yangilanadi.',
  braceletAddMoreHint:
    'Bilaguzuk oʻlchasa, qondagi kislorod va zoʻriqish bahosi ham oʻqiladi. Bilaguzuk ularni oʻlchamasa ham, qolgani avvalgidek ishlaydi.',

  // Место. Честно: это не слежение в реальном времени, а место, которое
  // телефон определил в последний раз, — при открытии приложения или, если
  // человек сам включил «Doim yangilash», и при закрытом.
  locationMine: 'Men qayerdaman',
  locationEnable: 'Qayerda ekanimni koʻrsatish',
  locationLocating: 'Joy aniqlanmoqda…',
  locationUnavailable: 'Joyni aniqlab boʻlmadi',
  locationUnavailableHint: 'Telefonda joylashuv (GPS) yoqilganini tekshiring.',
  locationOpenMap: 'Xaritada ochish',
  locationMapFailed: 'Xaritani ochib boʻlmadi',
  locationMineHint: 'Joy faqat ilovani ochganingizda yangilanadi.',
  // Кто видит место — по действующим согласиям, а не «все, кому разрешили»:
  // согласие, данное до появления места, его не открывает.
  locationSeenByMe: 'Uni faqat oʻzingiz koʻrasiz.',
  locationSeenByAllowed: 'Uni oʻzingiz va siz ruxsat bergan yaqinlaringiz koʻradi.',
  locationSeenLater:
    'Bu nuqta hozircha faqat telefoningizda — yaqinlaringiz avvalgi joyni koʻradi. Joy yangilanganda ular ham koʻradi.',
  // Раньше совет был «остановите и разрешите заново по новому коду» — связь
  // при этом рвалась. Теперь согласие обновляется на месте.
  locationHowToShare:
    'Avvalroq ruxsat olgan yaqinlaringiz joyni hali koʻrmaydi. Koʻrishi uchun: Sozlamalar → «Meni kim koʻradi» → «Ruxsatni yangilash».',
  // Неточная точка: «примерно», а не улица и дом.
  locationApprox: 'taxminan',
  locationApproxRadius: 'taxminan, ± {n} m',
  // Разрешения сейчас нет (было разовым), а прежняя точка осталась.
  locationPausedHint:
    'Joylashuvga ruxsat hozir yoʻq — bu oxirgi maʼlum joy, u yangilanmaydi.',
  locationRemove: 'Joyni olib tashlash',
  locationOfPatient: 'Qayerda',
  // Верно в обоих режимах: и когда место берётся при открытии приложения,
  // и когда человек сам включил «Doim yangilash».
  locationNotLive:
    'Bu jonli kuzatuv emas — telefon oxirgi marta aniqlagan joy. Qachonligi yuqorida yozilgan.',

  // «Обновлять всегда». Название — слово в слово как в тексте согласия
  // observe.v3: человек должен узнать там то, что включает здесь.
  locationAlways: 'Doim yangilash',
  // Про уведомление — с оговоркой: после перезагрузки телефона Android
  // возвращает обновление места сам, а уведомление — только когда
  // приложение откроют.
  locationAlwaysHint:
    'Batareyani biroz koʻproq sarflaydi. Yoniq paytda telefonda doimiy bildirishnoma turadi. Telefon qayta yoqilgach yoki esla yangilangach, u ilovani ochganingizda paydo boʻladi. Istalgan vaqtda oʻchirasiz.',
  // iOS постоянного уведомления не показывает — обещать его незачем.
  locationAlwaysHintIos: 'Batareyani koʻproq sarflaydi: joy har daqiqada yangilanadi, ekran burchagida koʻk belgi koʻrinadi. Istalgan vaqtda oʻchirasiz.',
  locationAlwaysOnHint: 'Yoʻlda boʻlganingizda joy har daqiqada yangilanadi — ilova yopiq paytda ham.',
  // Перед системным экраном: Android 11+ уводит человека в настройки, и без
  // этой строки он не знает, что там нажать.
  locationAlwaysAsk:
    'Hozir telefon sozlamalari ochiladi. U yerda «Har doim ruxsat berilsin»ni tanlang va ilovaga qayting.',
  locationAlwaysAskDialog: 'Hozir telefon ruxsat soʻraydi. «Har doim» degan javobni tanlang.',
  locationAlwaysContinue: 'Davom etish',
  locationAlwaysFailed: 'Yoqib boʻlmadi — qayta urinib koʻring',
  // Кто-то видит место по прежнему тексту согласия: фон запрещён, пока
  // человек не обновит это согласие.
  locationAlwaysBlocked:
    'Hozircha yoqib boʻlmaydi: yaqinlaringizdan biri joyni eski ruxsat bilan koʻradi. Avval Sozlamalar → «Meni kim koʻradi» → «Ruxsatni yangilash».',
  // Постоянное уведомление Android, пока «Doim yangilash» включено.
  locationAlwaysNotifTitle: 'esla joyingizni yangilab turibdi',
  locationAlwaysNotifBody:
    'Buni oʻzingiz yoqgansiz. Oʻchirish: esla → «Men qayerdaman» → «Doim yangilash».',

  // Настройки
  settings: 'Sozlamalar',
  language: 'Til',
  textSize: 'Harf kattaligi',
  textSizeNormal: 'Oddiy',
  textSizeLarge: 'Katta',
  textSizeHuge: 'Juda katta',
  textSizeMax: 'Eng katta',
  boldText: 'Harflar qalinligi',
  boldTextOff: 'Oddiy',
  boldTextOn: 'Qalin',
  motion: 'Interfeys harakati',
  motionFull: 'Toʻliq',
  motionReduced: 'Kamroq',
  motionOff: 'Oʻchirilgan',
  motionHint:
    'Tirik shakllar va silliq oʻtishlar. Harakat chalgʻitsa yoki telefon sekinlashsa, kamaytiring yoki oʻchiring.',
  motionSystemHint:
    'Telefonda «Harakatni kamaytirish» yoqilgan — ilova telefon sozlamasiga boʻysunadi.',
  appearancePreview: 'Qanday koʻrinadi',
  notifications: 'Eslatmalar',
  notificationsOn: 'Eslatmalar yoqilgan',
  notificationsOff: 'Eslatmalar oʻchirilgan',
  notificationsAsk: 'Ruxsat berish',
  notificationsDeniedHint:
    'Eslatmalar oʻchirilgan — ilova dori vaqtini eslata olmaydi. Telefon sozlamalarida ruxsat bering.',
  remindersChecking: 'Tekshirilmoqda…',
  remindersActive: 'Eslatmalar ishlayapti. Kunlik qabullar: {count}',
  remindersNone: 'Hali birorta eslatma qoʻyilmagan',
  remindersRecheck: 'Tekshirish',
  repeatReminders: 'Ichganimni belgilamagunimcha qayta eslatish',
  repeatOn: 'Har 5 daqiqada',
  repeatOff: 'Bir marta',
  reminderTest: 'Bir daqiqadan keyin sinov eslatmasi',
  reminderTestBody: 'Dori eslatmasi shunday keladi. Hech narsani belgilash shart emas.',
  reminderTestWaiting:
    'Bir daqiqadan keyin keladi. Ekranni qulflang: eslatma qulflangan ekranda ham koʻrinishi kerak.',
  lockScreenAsk: 'Qulflangan ekranda koʻrinmadimi?',
  lockScreenTitle: 'Telefonda qulflangan ekranda koʻrsatish oʻchirilgan',
  lockScreenXiaomi:
    'Xiaomi, Redmi, POCO: ochilgan sozlamalarda «Qulflangan ekran»ni yoqing. Yordam bermasa: Sozlamalar → Ilovalar → esla → Boshqa ruxsatlar → «Qulflangan ekran».',
  lockScreenSamsung:
    'Samsung: Sozlamalar → Bildirishnomalar → «Qulflangan ekrandagi bildirishnomalar» → «Kartalar»ni tanlang (odatda «Belgilar» turadi — burchakda faqat belgi koʻrinadi). Shu yerda: «Qalqib chiquvchi bildirishnoma uslubi» → «Qisqa» → «Ekran oʻchiq boʻlsa ham koʻrsatish», shunda ekran yonadi.',
  lockScreenOther:
    'Ochilgan sozlamalarda esla bildirishnomalarini qulflangan ekranda koʻrsatishni yoqing.',
  lockScreenOpen: 'Bildirishnoma sozlamalarini ochish',
  reminderTestArrived: 'Sinov eslatmasi keldi — eslatmalar ishlayapti.',
  reminderTestMissing: 'Sinov eslatmasi kelmadi',
  reminderBatteryHint:
    'Ehtimol, telefon batareyani tejash uchun esla’ni uxlatib qoʻygan. Ilova sozlamalarini oching → Batareya → «Cheklovsiz». Samsung’da yana: Sozlamalar → Batareya → «Fon rejimidagi cheklovlar» → «Hech qachon uxlatilmaydigan ilovalar» → esla’ni qoʻshing.',
  openAppSettings: 'Ilova sozlamalarini ochish',
  remindersFailed: 'Baʼzi eslatmalar qoʻyilmadi',
  remindersFailedHint:
    'Qoʻyilmadi: {names}. Avvalgi eslatmalari oʻchirilmadi — eslatma keladi, lekin matni eski boʻlishi mumkin. «Eslatmalar» boʻlimida «Tekshirish»ni bosing.',
  remindersBudgetHint:
    'Telefon hamma eslatmani bir vaqtda saqlab turolmaydi — yaqin kunlardagisi qoʻyildi. Keyingilari ilovani ochganingizda oʻzi qoʻshiladi, shuning uchun ilovani vaqti-vaqti bilan ochib turing.',
  voice: 'Ovozli yordamchi',
  voiceUnavailable: 'Bu telefonda oʻzbek ovozi topilmadi',
  voiceUnavailableHint: 'Matn bilan yozishda davom etishingiz mumkin.',
  profile: 'Profil',
  name: 'Ism',
  birthYear: 'Tugʻilgan yil',
  telegramSection: 'Telegramga ogohlantirish',
  telegramHint:
    'Xavfli belgini belgilasangiz yoki telefon uzoq vaqt javob bermasa, yaqiningizga telegramda xabar boradi. Unga ilova kerak emas.',
  telegramGetLink: 'Havola olish',
  telegramNewLink: 'Yangi havola',
  telegramShareLink: 'Yaqiningizga yuborish',
  telegramLinkHint:
    'Havolani yaqiningizga yuboring — u ochib «Start» bosadi, keyin siz «Meni kim koʻradi»da ruxsat berasiz.',
  telegramCodeHint: 'Havola ochilmasa, yaqiningiz botga shu kodni yuborsin.',
  telegramSubscribers: 'Ogohlantirish oladi',
  telegramNoSubscribers: 'Hozircha hech kim obuna emas',
  telegramRemove: 'Obunani bekor qilish',
  telegramRemoveConfirm: '{name}ni ogohlantirishlardan chiqaramizmi?',
  telegramRemoveFailed: 'Obunani bekor qilib boʻlmadi — qayta urinib koʻring',
  telegramSomeone: 'Yaqiningiz',
  telegramDetails: 'Xabarda nima yozilsin',
  telegramDetailsOn: 'Belgi',
  telegramDetailsOff: 'Faqat «tekshiring»',
  telegramDetailsHint:
    'Telegram — tashqi xizmat. Belgisiz xabar sizda nima boʻlganini oshkor qilmaydi, lekin yaqiningiz shoshilinchligini ham tushunmaydi.',
  telegramDetailsFailed: 'Tanlov saqlanmadi: xabarda belgi yozilishi mumkin',
  telegramTest: 'Aloqani tekshirish',
  telegramTestSent: 'Yetkazildi: {count}',
  telegramTestNobody: 'Yuborishga hech kim yoʻq — avval yaqiningizni obuna qiling',
  telegramTestFailed: 'Yuborib boʻlmadi',
  telegramNotReady: 'Bot hali sozlanmagan',
  telegramLinkFailed: 'Havola olinmadi',
  telegramLinkFailedHint: 'Internetni tekshirib, qayta urinib koʻring.',
  telegramAlarmSent: 'Yaqinlar ogohlantirildi: {count}',

  // Кто видит человека. Согласие адресное: пациент разрешает конкретному
  // наблюдателю, которого видит по имени, а не «всем, кто введёт код».
  // Ключи consent* до consentWhere собирает src/lib/consent.ts, и их текст
  // закреплён хэшем в базе (esla.consent_texts): правка без новой версии
  // роняет consent.test.ts.
  consentAppTitle: '{observer} dori ichishingizni koʻrib turmoqchi. Ruxsat berasizmi?',
  consentTelegramTitle:
    '{observer} Telegramda siz haqingizda ogohlantirish olmoqchi. Ruxsat berasizmi?',
  consentFromCode:
    'Bu soʻrov siz bergan kod yoki havola orqali keldi. Bu odamni tanimasangiz, «Ruxsat bermayman»ni bosing.',
  consentSeesTitle: 'U nimani koʻradi:',
  consentSeesName: '• ismingiz;',
  consentSeesMeds: '• dorilaringiz nomi, miqdori va vaqti, «Ichdim» bosilgan-bosilmagani;',
  consentSeesAlarm: '• xavfli belgini bossangiz — qaysi belgi va qachon;',
  consentSeesBracelet: '• bilaguzuk boʻlsa — oxirgi yurak urishi, qadamlar va uyqu;',
  consentSeesLastSeen: '• ilovani oxirgi marta qachon ochganingiz.',
  // observe.v2: к браслету добавились кислород и оценка напряжения, близкому —
  // место. Прежние ключи не трогаем: на них ссылаются уже данные согласия.
  consentSeesBracelet2:
    '• bilaguzuk boʻlsa — oxirgi yurak urishi, qondagi kislorod, zoʻriqish bahosi, qadamlar va uyqu;',
  consentSeesLocation: '• ilovani oxirgi marta ochganingizda qayerda boʻlganingiz;',
  // observe.v3: место может обновляться и при закрытом приложении — только
  // если человек сам это включил.
  consentSeesLocation3:
    '• qayerda ekanligingiz: ilovani ochganingizda, «Doim yangilash»ni oʻzingiz yoqsangiz — ilova yopiq paytda ham;',
  consentClinicTitle:
    '{observer} dori ichishingizni va bilaguzuk koʻrsatkichlarini koʻrib turmoqchi. Ruxsat berasizmi?',
  consentClinicFromCode:
    'Bu soʻrov siz kiritgan klinika kodi orqali yaratildi. Bu klinikani tanimasangiz, «Ruxsat bermayman»ni bosing.',
  consentClinicSeesTitle: 'Klinika xodimlari nimani koʻradi:',
  consentClinicNoLocation: 'Qayerda ekanligingizni klinika koʻrmaydi.',
  consentClinicNotWatching:
    'Klinika sizni kechayu kunduz kuzatib turmaydi va xabar olmaydi. Ahvolingiz yomonlashsa, 103 ga qoʻngʻiroq qiling.',
  consentClinicStop:
    'Istalgan vaqtda Sozlamalar → «Meni kim koʻradi» boʻlimida toʻxtatasiz. Shundan keyin klinika hech narsa koʻrmaydi.',
  consentClinicWhere: 'Maʼlumot esla serverida (Germaniya) saqlanadi.',
  consentMessages:
    'Dori belgilanmasa, xavfli belgi boʻlsa yoki telefoningiz uzoq jim tursa, uning telefoniga xabar boradi: ismingiz va belgi yoki dori nomi bilan.',
  consentTelegramGets:
    'Dori belgilanmasa, xavfli belgi boʻlsa yoki telefoningiz uzoq jim tursa, unga Telegramda xabar boradi: ismingiz va belgi yoki dori nomi bilan. Boshqa maʼlumotingizni u koʻrmaydi.',
  consentStays:
    'Tahlillar, tashxislar, shifokor xulosalari va oʻzingiz yozgan gaplar telefoningizda qoladi.',
  consentStop:
    'Istalgan vaqtda Sozlamalar → «Meni kim koʻradi» boʻlimida toʻxtatasiz. Shundan keyin u hech narsa koʻrmaydi va xabar olmaydi. Unga yetib borgan xabarlarni qaytarib boʻlmaydi.',
  consentWithout: 'Ruxsat bermasangiz ham dori eslatmalari odatdagidek ishlaydi.',
  consentWhere:
    'Maʼlumot esla serverida (Germaniya) saqlanadi, xabarlar Google va Telegram orqali yetkaziladi.',
  consentAllow: 'Ruxsat beraman',
  consentDecline: 'Ruxsat bermayman',
  consentListen: 'Ovoz bilan eshitish',
  consentFailed: 'Saqlanmadi — internetni tekshirib, qayta bosing',
  consentAllowed: 'Ruxsat berildi. Endi {name} sizni koʻradi.',
  consentDeclined: 'Yaxshi. U sizni koʻrmaydi.',
  consentChanged: 'Soʻrov oʻzgardi. Yopib, uni qaytadan koʻrib chiqing.',
  consentGone: 'Bu soʻrov endi yoʻq — uni bekor qilishgan.',
  // Обновление согласия у того, кто уже видит: связь остаётся, человек
  // читает новый текст и подтверждает его. Отказ ничего не останавливает.
  observerOutdated: 'Keyinroq qoʻshilgan narsalarni hali koʻrmaydi.',
  observerRenew: 'Ruxsatni yangilash',
  consentRenewIntro:
    '{name} sizni allaqachon koʻradi. Quyida — yangilangan matn: unda keyinroq qoʻshilgan narsalar ham bor. Rozi boʻlsangiz, shular ham koʻrinadi. Rozi boʻlmasangiz, hammasi avvalgidek qoladi.',
  consentRenewLater: 'Hozircha kerak emas',
  consentRenewed: 'Yangilandi. Endi {name} keyinroq qoʻshilgan narsalarni ham koʻradi.',
  consentRenewChanged: 'Uning nomi oʻzgardi. Yopib, roʻyxatdan qaytadan oching.',
  consentRenewGone: 'Bu ruxsat endi yoʻq — u toʻxtatilgan.',
  observersSection: 'Meni kim koʻradi',
  observersEmpty: 'Hozircha sizni hech kim koʻrmaydi',
  // «Не смогли узнать» — не «никто»: на экране согласия ложное спокойствие
  // хуже любой ошибки.
  observersFailed: 'Kim koʻrishini bilib boʻlmadi',
  observersFailedHint:
    'Bu hech kim koʻrmaydi degani emas. Internetni tekshirib, qayta urinib koʻring.',
  observersLost: 'Bulut bilan oldingi aloqa uzildi',
  observersLostHint:
    'Ilova uni tiklay olmadi. Yaqinlaringiz sizni yana koʻrishi uchun yuqorida yangi kod oling.',
  observersCount: 'Sizni koʻradi: {n}',
  observerRequest: '{name} sizni koʻrmoqchi',
  observerRequestOpen: 'Koʻrib chiqish',
  observerWaiting: 'Ruxsatingizni kutyapti',
  observerSince: 'Ruxsat berilgan: {date}',
  observerKindApp: 'Ilovada',
  observerKindTelegram: 'Telegramda',
  observerKindClinic: 'Klinika',
  observerUnnamed: 'Ismini yozmagan yaqin',
  observerStop: 'Toʻxtatish',
  observerStopConfirm:
    '{name} endi sizni koʻrmaydi va xabar olmaydi. Dori eslatmalari ishlayveradi. Toʻxtatilsinmi?',
  observerStopFailed: 'Toʻxtatib boʻlmadi — qayta urinib koʻring',

  // Клиника — такой же наблюдатель, но не «он» и сообщений не получает:
  // для неё свои слова там, где общие звучали бы неправдой.
  observerRequestClinic: '{name} koʻrsatkichlaringizni koʻrmoqchi',
  consentAllowedClinic: 'Ruxsat berildi. Endi sizni klinika koʻradi: {name}.',
  consentDeclinedClinic: 'Yaxshi. Klinika sizni koʻrmaydi.',
  observerStopConfirmClinic:
    '{name} endi sizni koʻrmaydi. Dori eslatmalari ishlayveradi. Toʻxtatilsinmi?',
  clinicSection: 'Klinika',
  clinicHint:
    'Klinika sizga kod bergan boʻlsa, shu yerga kiriting. Keyin uning nomini koʻrib, oʻzingiz ruxsat berasiz.',
  clinicCode: 'Klinika kodi',
  clinicNameHint: 'Klinika sizni roʻyxatda shu ism bilan koʻradi.',
  clinicJoin: 'Klinikaga ulanish',
  clinicNotFound: 'Bunday kodli klinika topilmadi. Kodni tekshirib, qayta kiriting.',
  clinicFailed: 'Klinikaga ulanib boʻlmadi',
  clinicRequested: '{name}: soʻrov pastda — «Koʻrib chiqish»ni bosing',
  clinicAlready: '{name} allaqachon ulangan',
  inviteUsed: 'Kod ishlatildi — soʻrov pastda',
  claimNameHint: 'Siz kuzatadigan kishi sizni roʻyxatda shu ism bilan koʻradi.',
  claimPending: 'Soʻrov yuborildi',
  claimPendingHint:
    'Yaqiningiz oʻz telefonida «Ruxsat beraman»ni bosgach, uning holati shu yerda koʻrinadi.',
  claimCancel: 'Soʻrovni bekor qilish',

  pushSection: 'Bu telefondagi ogohlantirishlar',
  pushReady: 'Ogohlantirishlar bu telefonga keladi',
  pushDenied: 'Ogohlantirishlar taqiqlangan',
  pushDeniedHint:
    'Telefon sozlamalarida ruxsat bering, aks holda ogohlantirish faqat telegramga keladi.',
  pushUnavailable: 'Bu telefon push-ogohlantirishni qoʻllamaydi',
  pushUnavailableHint: 'Ogohlantirish telegramga keladi — eski telefonlarda u ishonchliroq.',
  pushUnavailableIos: 'iPhone’da ogohlantirishlar telegramga keladi',
  pushUnavailableIosHint: 'Telegramni hali ulamagan boʻlsangiz, ulang: ogohlantirishlar oʻsha yerga keladi.',
  pushRetry: 'Qayta urinish',
  pushChecking: 'Tekshirilmoqda…',
  pushNotRegistered: 'Bu telefon hali qayd etilmadi',
  pushNotRegisteredHint:
    'Ulanib boʻlmadi — ogohlantirish hozircha telegramga keladi. Qayta urinib koʻring.',
  pushNeedsParentHint:
    'Ogohlantirish siz qoʻshgan odam haqida keladi. «Kuzatuv» boʻlimida uning kodini kiriting.',

  about: 'Ilova haqida',
  aboutText:
    '«esla» — oʻzbek tilidagi «eslamoq» feʼlidan: yodda tut, unutma. Yaqinlarni esla. Dorilarni esla.',

  // Дни недели (короткие, как в презентации)
  dowMon: 'Du',
  dowTue: 'Se',
  dowWed: 'Ch',
  dowThu: 'Pa',
  dowFri: 'Ju',
  dowSat: 'Sh',
  dowSun: 'Ya',

  // Уведомления
  notifTitle: 'Dori vaqti',
  notifBody: '{name} {dosage}',
  notifBodyWithMeal: '{name} {dosage} · {meal}',
  notifRepeatTitle: 'Dori hali ichilmadi',
  notifMissedTitle: 'Dori oʻtkazib yuborildi',
  notifMissedBody: '{name} — {time} dagi dori ichilmadi',
  notifBraceletTitle: 'Bilaguzukni taqishni unutmang',
  notifBraceletBody: 'Bilaguzuk ulanmagan — eslatmalar telefonga keladi',
  alarmLater: '10 daqiqadan keyin',
  alarmTestOk: 'Ishlayapti',
  alarmTestClose: 'Yopish',
  alarmSetting: 'Dori haqida qanday eslatish',
  alarmOnLabel: 'Butun ekranli budilnik',
  alarmOffLabel: 'Oddiy bildirishnoma',
  phoneSetupTitle: 'Telefonni sozlash',
  phoneSetupIntro:
    'Eslatma oʻz vaqtida jiringlashi va qulflangan ekranda koʻrinishi uchun. Bir marta qilinadi.',
  phoneSetupProgress: '{total} tadan {done} tasi tayyor',
  phoneSetupAllDone: 'Telefon sozlangan',
  phoneSetupMarkDone: 'Bajardim',
  phoneSetupFinish: 'Tayyor',
  phoneSetupLater: 'Keyinroq tugataman',
  phoneSetupMissing: 'Sozlanmagan qadamlar: {count}',
  phoneSetupWarning: 'Telefon oʻz vaqtida eslatmasligi mumkin',
  phoneSetupFix: 'Sozlash',
  setupAllow: 'Ruxsat berish',
  setupOpen: 'Ochish',
  setupNotifTitle: 'Bildirishnomalarga ruxsat',
  setupNotifWhy: 'Busiz telefon birorta ham eslatmani koʻrsatmaydi.',
  setupExactTitle: 'Aniq vaqt',
  setupExactWhy:
    'Eslatma daqiqama-daqiqa kelishi uchun. «Budilniklar va eslatmalar» ekrani ochiladi — u yerda esla’ni yoqing.',
  setupBatteryTitle: 'Fonda ishlash',
  setupBatteryWhy:
    'Telefon batareyani tejab, ilovalarni uxlatib qoʻyadi — uxlagan ilova eslatmaydi. Telefon ruxsat soʻraydi: «Ruxsat berish»ni bosing.',
  setupFullTitle: 'Butun ekranli budilnik',
  setupFullWhy:
    'Vaqti kelganda ekran oʻzi yonib, katta tugmani koʻrsatishi uchun. Ochilgan ekranda tugmachani yoqing.',
  setupSamsungSleepTitle: 'Samsung: esla’ni uxlatmaslik',
  setupSamsungSleepWhy:
    'Samsung uzoq ochilmagan ilovalarni oʻzi uxlatadi va eslatmalar kelmay qoladi. Sozlamalar → Batareya → «Fon rejimidagi cheklovlar»: «Ishlatilmayotgan ilovalarni uxlatish»ni oʻchiring, keyin «Hech qachon uxlatilmaydigan ilovalar» → «+» → esla.',
  setupBatteryOpen: '«Batareya»ni ochish',
  setupSamsungLockTitle: 'Samsung: qulflangan ekran',
  setupXiaomiTitle: 'Xiaomi: avtomatik ishga tushish',
  setupXiaomiWhy:
    'Xiaomi, Redmi va POCO ilovaning oʻzi ishga tushishiga yoʻl qoʻymaydi. Ochilgan «Avtomatik ishga tushirish» roʻyxatidan esla’ni topib, tugmachasini yoqing.',
  setupXiaomiLockTitle: 'Xiaomi: qulflangan ekran',
  setupRestrictedTitle: 'Telefon esla’ga fonda ishlashni taqiqlagan',
  setupRestrictedWhy:
    'Bunday taqiq bilan budilnik ishlamaydi. Ilova sozlamalarida «Batareya»ni ochib, «Cheklovsiz»ni tanlang.',
  setupUnusedTitle: 'Uzoq ochilmasa ham toʻxtatmaslik',
  setupUnusedWhy:
    'Android uzoq kirilmagan ilovalarni oʻzi toʻxtatadi va ruxsatlarini olib qoʻyadi. Ochilgan ekranda «Ishlatilmasa, faoliyatni toʻxtatish»ni oʻchiring (Samsung’da — «Ilova ishlatilmasa, ruxsatlarni olib tashlash»).',
  setupXiaomiBatteryTitle: 'Xiaomi: batareyani tejash',
  setupXiaomiBatteryWhy:
    'Ochilgan ekranda esla uchun «Cheklovlarsiz»ni tanlang — aks holda telefon ilovani fonda yopib qoʻyadi.',
  sourcesTitle: 'Health Connect’da 3 kun ichida nima bor',
  sourcesNoPermission:
    'esla’ga Health Connect’dan oʻqishga ruxsat berilmagan. Pastdagi «Health Connect’ni ochish» → «Ilovalar ruxsati» → esla → hammasini yoqing.',
  sourcesEmpty:
    'Health Connect boʻsh: 3 kun ichida unga hech bir ilova hech narsa yozmagan. Demak, bilaguzuk ilovasi maʼlumotni u yerga uzatmayapti. Mi Fitness’da: Profil → «Uchinchi tomon maʼlumotlari» → Health Connect → yoqing.',
  sourcesNoBandApp:
    'Maʼlumot bor, lekin faqat shulardan: {apps}. Bilaguzuk ilovasi (Mi Fitness) Health Connect’ga yozmayapti. Mi Fitness’da: Profil → «Uchinchi tomon maʼlumotlari» → Health Connect → yoqing va maʼlumot turlarini belgilang.',
  sourcesBandNoHeart:
    'Bilaguzuk ilovasi Health Connect’ga yozmoqda, lekin yozuvlar orasida yurak urishi yoʻq. Xiaomi bilaguzuklari pulsni faqat mashgʻulot paytida uzatadi — bu Mi Fitness cheklovi, sozlama bilan oʻzgarmaydi.',
  sourcesRowDenied: 'oʻqishga ruxsat yoʻq',
  sourcesRowNone: 'yozuv yoʻq',
  sourcesRowSome: 'yozuvlar: {count} · {apps} · oxirgisi {time}',
  setupBandTitle: 'Bilaguzuk',
  setupBandWhy:
    'Bilaguzuk eslatmada titrashi uchun: bilaguzuk ilovasida «Ilova bildirishnomalari»ni ochib, esla’ni yoqing. Bilaguzuk ilovasiga ham fonda ishlashga ruxsat bering — esla kabi.',
  setupBandOpen: 'Bilaguzuk ilovasini ochish',
  setupIosAlarmsTitle: 'Budilniklarga ruxsat bering',
  setupIosAlarmsWhy:
    'Shunda eslatma budilnik kabi jiringlaydi: qulf ekrani ustida, ovozsiz rejimda va «Fokus»da ham. Telefon soʻraydi — «Ruxsat berish»ni bosing. Avval rad etgan boʻlsangiz: Sozlamalar → esla → «Budilniklar».',
  setupIosUpdateTitle: 'iPhone’ni iOS 26 gacha yangilang',
  setupIosUpdateWhy:
    'Qulf ekrani ustidagi budilnik faqat iOS 26 dan boshlab bor. Hozircha eslatmalar oddiy bildirishnoma boʻlib keladi. Sozlamalar → Asosiy → Dasturiy taʼminotni yangilash.',
  setupIosRefreshTitle: 'Kontentni yangilash',
  setupIosRefreshWhy:
    'esla fonda jadvalni tekshirib, yaqinlaringizga puls va uyquni yuborishi uchun. Sozlamalar → esla → «Kontentni yangilash»ni yoqing.',
  setupIosLowPowerTitle: 'Quvvatni tejash rejimi yoqilgan',
  setupIosLowPowerWhy:
    'Bu rejimda iPhone ilovalarni kamroq uygʻotadi va maʼlumotlar yaqinlarga kechikib boradi. Budilnik baribir jiringlaydi, lekin oʻchirgan maʼqul: Sozlamalar → Batareya → «Quvvatni tejash rejimi».',
  setupIosLockScreenTitle: 'Qulf ekranidagi bildirishnomalar',
  setupIosLockScreenWhy:
    'Hozir esla bildirishnomalari qulflangan ekranda koʻrinmaydi. Ochilgan sozlamalarda «Qulf ekrani»ni yoqing.',
  setupIosHealthTitle: 'Bilaguzuk → «Salomatlik»',
  setupIosHealthWhy:
    'esla puls va uyquni «Salomatlik» ilovasidan oʻqiydi. Mi Fitness’da: Profil → «Tashqi maʼlumotlar» → «Apple Salomatlik» → yoqing va barcha turlarga ruxsat bering. Soʻng «Salomatlik»da Profil → Ilovalar → esla → hammasini yoqing.',
  setupIosHealthOpen: '«Salomatlik»ni ochish',
  setupIosBandTitle: 'Bilaguzukdagi eslatmalar',
  setupIosBandWhy:
    'Mi Fitness’da bilaguzukni oching → «Ilova bildirishnomalari» → esla’ni yoqing. iPhone bilaguzukka faqat bildirishnomalarni uzatadi, shuning uchun bilaguzukda eslatmaning takrorlari titraydi.',
  setupTestTitle: 'Sinov',
  setupTestWhy:
    'Tugmani bosing va telefonni qulflang. 20 soniyadan keyin u jiringlab, tugmali oynani koʻrsatishi kerak.',
  setupTestDo: 'Budilnikni sinash',
  setupTestWaiting: 'Telefonni qulflang va 20 soniya kuting.',
  setupTestFailed: 'Budilnikni qoʻyib boʻlmadi.',
} as const;
