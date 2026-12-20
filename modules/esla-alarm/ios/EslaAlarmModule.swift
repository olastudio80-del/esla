import ExpoModulesCore
import UIKit
import UserNotifications

struct AlarmInput: Record {
  @Field var id: String = ""
  @Field var at: Double = 0
  @Field var title: String = ""
  @Field var body: String = ""
  @Field var took: String = ""
  @Field var later: String = ""
  @Field var plannedAt: String = ""

  var spec: EslaAlarmSpec {
    EslaAlarmSpec(id: id, at: at, title: title, body: body, took: took, later: later, plannedAt: plannedAt)
  }
}

/// Тот же модуль, что на Android (src/features/alarm.ts), но на AlarmKit.
/// Экраны настроек, которых у iPhone нет (батарея, автозапуск, окно во весь
/// экран), отвечают false: экран настройки их на iPhone не показывает.
public class EslaAlarmModule: Module {
  public func definition() -> ModuleDefinition {
    Name("EslaAlarm")

    /// Есть ли AlarmKit (iOS 26+). Без него напоминания идут уведомлениями.
    Constant("supported") { EslaAlarmCore.supported }

    AsyncFunction("setAlarms") { (alarms: [AlarmInput], due: [String]) in
      try await EslaAlarmCore.replace(alarms.filter { !$0.id.isEmpty }.map(\.spec), due: Set(due))
    }

    AsyncFunction("schedule") { (alarm: AlarmInput) in
      try await EslaAlarmCore.add(alarm.spec)
    }

    AsyncFunction("ringNow") { (alarm: AlarmInput) in
      var spec = alarm.spec
      spec.at = Date().timeIntervalSince1970 * 1000
      try await EslaAlarmCore.add(spec)
    }

    AsyncFunction("silence") { (id: String) in
      EslaAlarmCore.silence(id)
    }

    AsyncFunction("takePending") { () -> [String] in
      EslaAlarmCore.takePending()
    }

    AsyncFunction("postponed") { () -> [String: Double] in
      EslaAlarmCore.postponed()
    }

    AsyncFunction("count") { () -> Int in
      EslaAlarmCore.count()
    }

    /// Разрешение на будильники: системный вопрос AlarmKit.
    AsyncFunction("requestAlarms") { () -> Bool in
      await EslaAlarmCore.requestAuthorization()
    }

    AsyncFunction("status") { () -> [String: Any] in
      let settings = await UNUserNotificationCenter.current().notificationSettings()
      let notifications = settings.authorizationStatus == .authorized
        || settings.authorizationStatus == .provisional
        || settings.authorizationStatus == .ephemeral
      let refresh = await MainActor.run { UIApplication.shared.backgroundRefreshStatus }
      let alarmKit = EslaAlarmCore.authorization()
      let version = ProcessInfo.processInfo.operatingSystemVersion
      return [
        "notifications": notifications,
        // На iPhone «точное время» и «окно поверх блокировки» — это одно
        // разрешение AlarmKit. Без AlarmKit (iOS до 26) просить нечего.
        "exactAlarms": alarmKit == "authorized" || alarmKit == "unsupported",
        "fullScreen": alarmKit == "authorized" || alarmKit == "unsupported",
        "alarmKit": alarmKit,
        // «Обновление контента» нужно фоновой сверке и чтению «Здоровья».
        "batteryUnrestricted": refresh == .available,
        "backgroundRestricted": refresh == .denied,
        "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled,
        "timeSensitive": settings.timeSensitiveSetting == .enabled,
        "lockScreen": settings.lockScreenSetting == .enabled,
        "manufacturer": "apple",
        "sdk": version.majorVersion,
        "bandApp": "",
      ]
    }

    AsyncFunction("openNotificationSettings") { () -> Bool in
      await Self.open(UIApplication.openNotificationSettingsURLString)
    }

    AsyncFunction("openAppDetails") { () -> Bool in
      await Self.open(UIApplication.openSettingsURLString)
    }

    // Разрешение AlarmKit и «Обновление контента» меняются в настройках
    // самого приложения.
    AsyncFunction("openExactAlarmSettings") { () -> Bool in
      await Self.open(UIApplication.openSettingsURLString)
    }

    AsyncFunction("openFullScreenSettings") { () -> Bool in
      await Self.open(UIApplication.openSettingsURLString)
    }

    AsyncFunction("openBatterySettings") { () -> Bool in
      await Self.open(UIApplication.openSettingsURLString)
    }

    AsyncFunction("openLockScreenSettings") { () -> Bool in
      await Self.open(UIApplication.openNotificationSettingsURLString)
    }

    AsyncFunction("askBattery") { () -> Bool in false }
    AsyncFunction("openAutostartSettings") { () -> Bool in false }
    AsyncFunction("openAppBatterySaver") { () -> Bool in false }
    AsyncFunction("openUnusedSettings") { () -> Bool in false }

    /// На iPhone «приложение» — это адрес вида x-apple-health://.
    AsyncFunction("openApp") { (url: String) -> Bool in
      await Self.open(url)
    }
  }

  /// Открыть адрес; не вышло — false, а не ошибка.
  @MainActor
  private static func open(_ address: String) async -> Bool {
    guard let url = URL(string: address) else { return false }
    return await UIApplication.shared.open(url)
  }
}
