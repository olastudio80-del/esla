import ActivityKit
import AppIntents
import CryptoKit
import Foundation
import SwiftUI
import UserNotifications

#if canImport(AlarmKit)
import AlarmKit
#endif

/// Будильник о приёме лекарства на iPhone — через AlarmKit (iOS 26).
///
/// Обычное уведомление iPhone показывает один раз и тихо, если включён
/// беззвучный режим или «Фокус». Будильник AlarmKit звонит, как будильник
/// «Часов»: поверх блокировки, сквозь беззвучный режим, пока человек не
/// ответит.
///
/// Кнопки:
/// - «Ichdim» (вторая кнопка) — приём отмечается; отметка ждёт приложение
///   здесь, в UserDefaults, и забирается при следующем запуске (takePending).
/// - системная «Стоп» — то же, что «позже»: звонок повторится через
///   10 минут. Выключить звонок, не приняв лекарство, нельзя нечаянно
///   превратить в отметку «принял».
///
/// Всё состояние — в UserDefaults приложения: кнопки будильника срабатывают,
/// когда JS может быть не запущен вовсе.
public struct EslaAlarmSpec: Codable, Equatable {
  public var id: String
  /// Когда звонить, миллисекунды.
  public var at: Double
  public var title: String
  public var body: String
  public var took: String
  public var later: String
  /// Что отметить по «принял». Пусто — пробный звонок.
  public var plannedAt: String

  public init(id: String, at: Double, title: String, body: String, took: String, later: String, plannedAt: String) {
    self.id = id
    self.at = at
    self.title = title
    self.body = body
    self.took = took
    self.later = later
    self.plannedAt = plannedAt
  }
}

#if canImport(AlarmKit)
/// Данных к окну будильника не прикладываем: всё нужное — в заголовке.
@available(iOS 26.0, *)
public struct EslaAlarmMeta: AlarmMetadata {
  public init() {}
}
#endif

public enum EslaAlarmCore {
  /// Через сколько минут звонит снова после «позже».
  public static let laterMinutes: Double = 10

  private static let specsKey = "esla.alarm.specs"
  private static let pendingKey = "esla.alarm.pending"
  private static let postponedKey = "esla.alarm.postponed"
  private static let defaults = UserDefaults.standard
  private static let lock = NSLock()

  /// Создатель кнопок «Ichdim» и «позже» живёт в приложении (EslaAlarmIntents.swift,
  /// его кладёт туда плагин withEslaAlarm): системе нужны намерения, описанные
  /// в самом приложении. Модуль получает их отсюда.
  ///
  /// Тип — `(String) -> (taken: any LiveActivityIntent, later: any LiveActivityIntent)`.
  /// Хранится как Any: хранимое свойство нельзя пометить «только с iOS 26».
  public static var intents: Any?

  // MARK: - Хранилище

  static func now() -> Double { Date().timeIntervalSince1970 * 1000 }

  private static func loadSpecs() -> [String: EslaAlarmSpec] {
    guard let data = defaults.data(forKey: specsKey),
          let specs = try? JSONDecoder().decode([String: EslaAlarmSpec].self, from: data)
    else { return [:] }
    return specs
  }

  private static func saveSpecs(_ specs: [String: EslaAlarmSpec]) {
    if let data = try? JSONEncoder().encode(specs) { defaults.set(data, forKey: specsKey) }
  }

  static func postponed() -> [String: Double] {
    (defaults.dictionary(forKey: postponedKey) as? [String: Double]) ?? [:]
  }

  private static func savePostponed(_ value: [String: Double]) {
    defaults.set(value, forKey: postponedKey)
  }

  /// Забрать нажатия «принял», сделанные в окне будильника.
  public static func takePending() -> [String] {
    lock.lock()
    defer { lock.unlock() }
    let pending = defaults.stringArray(forKey: pendingKey) ?? []
    defaults.removeObject(forKey: pendingKey)
    return pending
  }

  private static func addPending(_ plannedAt: String) {
    lock.lock()
    defer { lock.unlock() }
    var pending = defaults.stringArray(forKey: pendingKey) ?? []
    if !pending.contains(plannedAt) { pending.append(plannedAt) }
    defaults.set(pending, forKey: pendingKey)
  }

  /// Номер будильника выводится из содержимого: тот же приём на то же время
  /// с тем же текстом — тот же номер, и переставлять его не нужно.
  static func uuid(for spec: EslaAlarmSpec) -> UUID {
    let key = "\(spec.id)|\(Int64(spec.at))|\(spec.title)|\(spec.body)"
    var bytes = Array(SHA256.hash(data: Data(key.utf8)).prefix(16))
    bytes[6] = (bytes[6] & 0x0F) | 0x50 // версия 5
    bytes[8] = (bytes[8] & 0x3F) | 0x80 // вариант RFC 4122
    return UUID(uuid: (
      bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
      bytes[8], bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]
    ))
  }

  // MARK: - Доступность и разрешение

  public static var supported: Bool {
    #if canImport(AlarmKit)
    if #available(iOS 26.0, *) { return true }
    #endif
    return false
  }

  /// 'authorized', 'denied', 'notDetermined' или 'unsupported'.
  public static func authorization() -> String {
    #if canImport(AlarmKit)
    if #available(iOS 26.0, *) {
      switch AlarmManager.shared.authorizationState {
      case .authorized: return "authorized"
      case .denied: return "denied"
      case .notDetermined: return "notDetermined"
      @unknown default: return "notDetermined"
      }
    }
    #endif
    return "unsupported"
  }

  public static func requestAuthorization() async -> Bool {
    #if canImport(AlarmKit)
    if #available(iOS 26.0, *) {
      do {
        return try await AlarmManager.shared.requestAuthorization() == .authorized
      } catch {
        return false
      }
    }
    #endif
    return false
  }

  // MARK: - Расписание

  /// Заменить расписание. due — приёмы, которые уже звонят и ждут ответа:
  /// их звонок не трогаем.
  public static func replace(_ specs: [EslaAlarmSpec], due: Set<String>) async throws {
    #if canImport(AlarmKit)
    guard #available(iOS 26.0, *) else { return }
    let manager = AlarmManager.shared
    let current = now()

    // «Позже» действует, пока приём не отмечен: отмеченные и давние забываем.
    let ids = Set(specs.map(\.id)).union(due)
    let postponed = postponed().filter { ids.contains($0.key) && $0.value > current - 6 * 3_600_000 }
    savePostponed(postponed)

    var wanted: [UUID: EslaAlarmSpec] = [:]
    for var spec in specs {
      if let until = postponed[spec.id], until > spec.at { spec.at = until }
      // Прошедшее не ставим: о нём напомнят повторы уведомлений.
      if spec.at <= current + 1000 { continue }
      wanted[uuid(for: spec)] = spec
    }

    let known = loadSpecs()
    var kept: [String: EslaAlarmSpec] = [:]
    for alarm in try manager.alarms {
      if wanted[alarm.id] != nil { continue }
      let spec = known[alarm.id.uuidString]
      if alarm.state == .alerting, let spec, due.contains(spec.id) {
        kept[alarm.id.uuidString] = spec
        continue
      }
      try? manager.cancel(id: alarm.id)
    }

    let existing = Set(try manager.alarms.map(\.id))
    var saved = kept
    for (id, spec) in wanted {
      saved[id.uuidString] = spec
      if existing.contains(id) { continue }
      try await schedule(spec, id: id)
    }
    saveSpecs(saved)
    #endif
  }

  /// Один будильник поверх расписания — для пробы.
  public static func add(_ spec: EslaAlarmSpec) async throws {
    #if canImport(AlarmKit)
    guard #available(iOS 26.0, *) else { return }
    var spec = spec
    spec.at = max(spec.at, now() + 2000)
    let id = uuid(for: spec)
    var specs = loadSpecs()
    specs[id.uuidString] = spec
    saveSpecs(specs)
    try await schedule(spec, id: id)
    #endif
  }

  /// Замолчать будильник этого приёма.
  public static func silence(_ alarmId: String) {
    #if canImport(AlarmKit)
    guard #available(iOS 26.0, *) else { return }
    let specs = loadSpecs()
    for alarm in (try? AlarmManager.shared.alarms) ?? [] where specs[alarm.id.uuidString]?.id == alarmId {
      if alarm.state == .alerting { try? AlarmManager.shared.stop(id: alarm.id) }
      else { try? AlarmManager.shared.cancel(id: alarm.id) }
    }
    #endif
  }

  public static func count() -> Int {
    #if canImport(AlarmKit)
    if #available(iOS 26.0, *) {
      return ((try? AlarmManager.shared.alarms) ?? []).filter { $0.state == .scheduled }.count
    }
    #endif
    return 0
  }

  #if canImport(AlarmKit)
  @available(iOS 26.0, *)
  private static func schedule(_ spec: EslaAlarmSpec, id: UUID) async throws {
    typealias Factory = (String) -> (taken: any LiveActivityIntent, later: any LiveActivityIntent)
    if intents == nil, let registry = NSClassFromString("EslaAlarmIntentsRegistry") as? NSObject.Type {
      _ = (registry as AnyObject).perform(NSSelectorFromString("register"))
    }
    guard let makeIntents = intents as? Factory else {
      throw NSError(domain: "EslaAlarm", code: 1, userInfo: [NSLocalizedDescriptionKey: "намерения будильника не подключены"])
    }
    // В окне AlarmKit есть только заголовок: лекарства пишем в него же.
    let names = spec.body.split(separator: "\n").joined(separator: ", ")
    let text = names.isEmpty ? spec.title : "\(spec.title): \(names)"
    let took = AlarmButton(text: "\(spec.took)", textColor: .white, systemImageName: "checkmark.circle.fill")

    let alert: AlarmPresentation.Alert
    if #available(iOS 26.1, *) {
      alert = AlarmPresentation.Alert(title: "\(text)", secondaryButton: took, secondaryButtonBehavior: .custom)
    } else {
      alert = AlarmPresentation.Alert(
        title: "\(text)",
        stopButton: AlarmButton(text: "\(spec.later)", textColor: .white, systemImageName: "clock"),
        secondaryButton: took,
        secondaryButtonBehavior: .custom
      )
    }
    let attributes = AlarmAttributes<EslaAlarmMeta>(
      presentation: AlarmPresentation(alert: alert),
      metadata: EslaAlarmMeta(),
      tintColor: Color(red: 0.83, green: 0.43, blue: 0.48)
    )
    let pair = makeIntents(id.uuidString)
    let configuration = AlarmManager.AlarmConfiguration<EslaAlarmMeta>.alarm(
      schedule: .fixed(Date(timeIntervalSince1970: spec.at / 1000)),
      attributes: attributes,
      stopIntent: pair.later,
      secondaryIntent: pair.taken,
      sound: .default
    )
    _ = try await AlarmManager.shared.schedule(id: id, configuration: configuration)
  }
  #endif

  // MARK: - Кнопки окна будильника

  /// «Ichdim»: отметить приём, снять его звонки и повторы.
  public static func taken(alarmID: String) async {
    let specs = loadSpecs()
    guard let spec = specs[alarmID] else { return }
    if !spec.plannedAt.isEmpty { addPending(spec.plannedAt) }
    var postponed = postponed()
    postponed.removeValue(forKey: spec.id)
    savePostponed(postponed)
    silence(spec.id)
    await removeRepeats(of: spec.plannedAt)
  }

  /// Системная «Стоп» — позвонить снова через 10 минут.
  public static func later(alarmID: String) async {
    var specs = loadSpecs()
    guard var spec = specs.removeValue(forKey: alarmID) else { return }
    saveSpecs(specs)
    // Пробный звонок «позже» просто закрывает.
    if spec.plannedAt.isEmpty { return }
    let until = now() + laterMinutes * 60_000
    var postponed = postponed()
    postponed[spec.id] = until
    savePostponed(postponed)
    spec.at = until
    try? await add(spec)
  }

  /// Повторы-уведомления о принятом приёме больше не нужны (их номера —
  /// esla.repeat.<ГГГГММДДЧЧММ>.<минуты>, см. src/lib/repeats.ts).
  private static func removeRepeats(of plannedAt: String) async {
    guard plannedAt.count >= 16 else { return }
    let compact = String(plannedAt.prefix(16)).replacingOccurrences(of: "-", with: "").replacingOccurrences(of: ":", with: "")
    let prefix = "esla.repeat.\(compact)."
    let center = UNUserNotificationCenter.current()
    let pending = await center.pendingNotificationRequests()
    let ids = pending.map(\.identifier).filter { $0.hasPrefix(prefix) }
    if !ids.isEmpty { center.removePendingNotificationRequests(withIdentifiers: ids) }
  }
}
