package uz.esla.alarm

import android.app.ActivityManager
import android.app.AlarmManager
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class AlarmInput : Record {
  @Field var id: String = ""
  @Field var at: Double = 0.0
  @Field var title: String = ""
  @Field var body: String = ""
  @Field var took: String = ""
  @Field var later: String = ""
  @Field var plannedAt: String = ""
}

class EslaAlarmModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  /** Открыть экран настроек телефона; не получилось — ответить false, а не упасть. */
  private fun open(intent: Intent): Boolean = try {
    val activity = appContext.currentActivity
    if (activity != null) activity.startActivity(intent)
    else context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    true
  } catch (e: Exception) {
    false
  }

  /** Перебрать экраны по очереди: у разных версий прошивки один и тот же экран зовётся по-разному. */
  private fun openFirst(vararg intents: Intent): Boolean = intents.any { open(it) }

  private fun component(pkg: String, cls: String) = Intent().setComponent(ComponentName(pkg, cls))

  private fun appDetails() =
    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))

  /**
   * Включён ли на Xiaomi «Автозапуск» для приложения: "on", "off" или "" —
   * узнать не удалось. Способ взят из проекта MIUI-autostart (MIT): у MIUI
   * есть свой класс с этим ответом. Официального способа нет, поэтому любой
   * сбой — это «не знаем», и шаг остаётся на отметку человека.
   */
  private fun miuiAutostart(): String = try {
    val utils = Class.forName("android.miui.AppOpsUtils")
    val method = utils.getDeclaredMethod("getApplicationAutoStart", Context::class.java, String::class.java)
    method.isAccessible = true
    when (method.invoke(null, context, context.packageName) as? Int) {
      0 -> "on"
      1 -> "off"
      else -> ""
    }
  } catch (e: Throwable) {
    ""
  }

  override fun definition() = ModuleDefinition {
    Name("EslaAlarm")

    AsyncFunction("setAlarms") { alarms: List<AlarmInput>, due: List<String> ->
      val specs = alarms.filter { it.id.isNotEmpty() }.map {
        AlarmSpec(it.id, it.at.toLong(), it.title, it.body, it.took, it.later, it.plannedAt)
      }
      val dueSet = due.toSet()
      AlarmStore.replace(context, specs, dueSet)
      // Отмеченное больше не звонит.
      AlarmRinger.silenceExcept(context, dueSet)
    }

    AsyncFunction("ringNow") { alarm: AlarmInput ->
      AlarmRinger.ring(
        context,
        AlarmSpec(alarm.id, System.currentTimeMillis(), alarm.title, alarm.body, alarm.took, alarm.later, alarm.plannedAt),
      )
    }

    /** Один будильник поверх расписания — для пробы с экрана настройки. */
    AsyncFunction("schedule") { alarm: AlarmInput ->
      AlarmStore.add(
        context,
        AlarmSpec(alarm.id, alarm.at.toLong(), alarm.title, alarm.body, alarm.took, alarm.later, alarm.plannedAt),
      )
    }

    AsyncFunction("silence") { id: String -> AlarmRinger.silence(context, id) }

    AsyncFunction("postponed") { AlarmStore.postponed(context) }

    AsyncFunction("count") { AlarmStore.count(context) }

    AsyncFunction("takePending") { AlarmStore.takePending(context) }

    /** Что на телефоне мешает будильнику — для экрана настройки. */
    AsyncFunction("status") {
      val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      val alarms = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      val notifications = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      val activity = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
      val bandApps = listOf("com.xiaomi.wearable", "com.mi.health", "com.xiaomi.hm.health", "com.huami.watch.hmwatchmanager")
      mapOf(
        "batteryUnrestricted" to power.isIgnoringBatteryOptimizations(context.packageName),
        // Человек (или прошивка) запретил приложению работать в фоне: будильники не сработают.
        "backgroundRestricted" to (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && activity.isBackgroundRestricted),
        // Android сам останавливает приложение, которое давно не открывали, и забирает
        // у него разрешения. Наш человек может месяцами отвечать только из будильника.
        "unusedExempt" to (Build.VERSION.SDK_INT < Build.VERSION_CODES.R || context.packageManager.isAutoRevokeWhitelisted),
        "miuiAutostart" to miuiAutostart(),
        "exactAlarms" to (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()),
        "fullScreen" to (Build.VERSION.SDK_INT < 34 || notifications.canUseFullScreenIntent()),
        "notifications" to notifications.areNotificationsEnabled(),
        "manufacturer" to Build.MANUFACTURER.lowercase(),
        "sdk" to Build.VERSION.SDK_INT,
        "bandApp" to (bandApps.firstOrNull { context.packageManager.getLaunchIntentForPackage(it) != null } ?: ""),
      )
    }

    /** Системный вопрос «не ограничивать батарею»: один ответ вместо похода по меню. */
    AsyncFunction("askBattery") {
      open(
        Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}")),
      ) || open(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
    }

    AsyncFunction("openExactAlarmSettings") {
      (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && open(
        Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:${context.packageName}")),
      )) || open(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}")))
    }

    AsyncFunction("openNotificationSettings") {
      open(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
    }

    AsyncFunction("openFullScreenSettings") {
      (Build.VERSION.SDK_INT >= 34 && open(
        Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:${context.packageName}")),
      )) || open(
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName),
      )
    }

    /** Экран батареи самого телефона: у Samsung там список «никогда не усыплять». */
    /**
     * Адреса экрана «Батарея» у разных версий One UI — из открытых проектов
     * AutoStarter, AppKillerManager и BatteryPermissionHelper.
     */
    AsyncFunction("openBatterySettings") {
      openFirst(
        component("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity"),
        component("com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"),
        Intent("com.samsung.android.sm.ACTION_BATTERY"),
        component("com.samsung.android.sm", "com.samsung.android.sm.ui.battery.BatteryActivity"),
        component("com.samsung.android.sm_cn", "com.samsung.android.sm.ui.battery.BatteryActivity"),
        Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS),
        Intent(Settings.ACTION_SETTINGS),
      )
    }

    /** Xiaomi: список «Автозапуск». Не открылся — настройки самого приложения. */
    AsyncFunction("openAutostartSettings") {
      openFirst(
        component("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"),
        Intent("miui.intent.action.OP_AUTO_START").addCategory(Intent.CATEGORY_DEFAULT),
        appDetails(),
      )
    }

    /** Xiaomi: экономия батареи именно для esla — там выбирают «Нет ограничений». */
    AsyncFunction("openAppBatterySaver") {
      val label = context.applicationInfo.loadLabel(context.packageManager).toString()
      openFirst(
        component("com.miui.powerkeeper", "com.miui.powerkeeper.ui.HiddenAppsConfigActivity")
          .putExtra("package_name", context.packageName)
          .putExtra("package_label", label),
        Intent("miui.intent.action.POWER_HIDE_MODE_APP_LIST").addCategory(Intent.CATEGORY_DEFAULT),
        appDetails(),
      )
    }

    /** Переключатель «приостанавливать, если не используется» в сведениях о приложении. */
    AsyncFunction("openUnusedSettings") {
      (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && open(
        Intent(Intent.ACTION_AUTO_REVOKE_PERMISSIONS, Uri.parse("package:${context.packageName}")),
      )) || open(appDetails())
    }

    AsyncFunction("openAppDetails") { open(appDetails()) }

    AsyncFunction("openLockScreenSettings") {
      open(Intent("android.settings.NOTIFICATION_SETTINGS")) || open(Intent(Settings.ACTION_SETTINGS))
    }

    AsyncFunction("openApp") { packageName: String ->
      val launch = context.packageManager.getLaunchIntentForPackage(packageName)
      launch != null && open(launch)
    }
  }
}
