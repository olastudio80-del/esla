// Создано плагином modules/esla-alarm/app.plugin.js — правьте там, а не в ios/.
//
// Кнопки окна будильника. Систему просят выполнить намерение, а намерения
// iOS ищет в самом приложении, не в подключённых модулях; поэтому они здесь,
// а вся работа — в модуле EslaAlarm.
import AppIntents
internal import EslaAlarm
import Foundation

@available(iOS 26.0, *)
struct EslaAlarmTakenIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Ichdim"
  static var isDiscoverable: Bool = false

  @Parameter(title: "Alarm")
  var alarmID: String

  init() {}

  init(alarmID: String) {
    self.alarmID = alarmID
  }

  func perform() async throws -> some IntentResult {
    await EslaAlarmCore.taken(alarmID: alarmID)
    return .result()
  }
}

@available(iOS 26.0, *)
struct EslaAlarmLaterIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Keyinroq"
  static var isDiscoverable: Bool = false

  @Parameter(title: "Alarm")
  var alarmID: String

  init() {}

  init(alarmID: String) {
    self.alarmID = alarmID
  }

  func perform() async throws -> some IntentResult {
    await EslaAlarmCore.later(alarmID: alarmID)
    return .result()
  }
}

/// Модуль находит этот класс по имени и просит подключить кнопки — так
/// не нужно править AppDelegate.
@objc(EslaAlarmIntentsRegistry)
final class EslaAlarmIntentsRegistry: NSObject {
  @objc static func register() {
    guard #available(iOS 26.0, *) else { return }
    let factory: (String) -> (taken: any LiveActivityIntent, later: any LiveActivityIntent) = { id in
      (taken: EslaAlarmTakenIntent(alarmID: id), later: EslaAlarmLaterIntent(alarmID: id))
    }
    EslaAlarmCore.intents = factory
  }
}
