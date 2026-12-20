package uz.esla.alarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri

/**
 * Сам звонок: уведомление, которое зажигает экран, показывает окно поверх
 * блокировки и звучит по кругу, пока человек не ответит.
 */
object AlarmRinger {
  private const val CHANNEL = "esla-ring-v1"
  private const val QUIET_CHANNEL = "esla-ring-quiet-v1"
  private const val NOTIFICATION_ID = 7301
  /**
   * Дольше этого подряд не звоним. Потом напоминание остаётся на шторке без
   * звука, а дальше о неотмеченном приёме напоминают повторы раз в пять минут.
   * Бесконечный звонок некому остановить, если человек в больнице, а телефон дома.
   */
  const val RING_MS = 3 * 60 * 1000L

  private fun manager(context: Context) =
    context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  private fun tag(id: String) = id.removeSuffix(AlarmStore.LATER_SUFFIX)

  private fun ensureChannels(context: Context) {
    val manager = manager(context)
    if (manager.getNotificationChannel(CHANNEL) == null) {
      // Свой сигнал приложения; нет его в сборке — системный звук будильника.
      val raw = context.resources.getIdentifier("esla_alarm", "raw", context.packageName)
      val sound: Uri = if (raw != 0) {
        Uri.parse("android.resource://${context.packageName}/$raw")
      } else {
        RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
      }
      manager.createNotificationChannel(
        NotificationChannel(CHANNEL, "Dori budilnigi", NotificationManager.IMPORTANCE_HIGH).apply {
          // Громкость будильника, а не уведомлений: её не убирают в ноль.
          setSound(
            sound,
            AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_ALARM)
              .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
              .build(),
          )
          enableVibration(true)
          vibrationPattern = longArrayOf(0, 700, 300, 700, 300, 700)
          lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        },
      )
    }
    if (manager.getNotificationChannel(QUIET_CHANNEL) == null) {
      manager.createNotificationChannel(
        NotificationChannel(QUIET_CHANNEL, "Dori budilnigi (ovozsiz)", NotificationManager.IMPORTANCE_LOW).apply {
          setSound(null, null)
          enableVibration(false)
          lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        },
      )
    }
  }

  private fun action(context: Context, spec: AlarmSpec, action: String): PendingIntent {
    val intent = Intent(context, AlarmReceiver::class.java)
      .setAction(action)
      .setData(Uri.parse("esla-alarm://${action.substringAfterLast('.')}/${Uri.encode(spec.id)}"))
      .putExtra(AlarmStore.EXTRA_SPEC, spec.toJson().toString())
    return PendingIntent.getBroadcast(
      context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun builder(context: Context, spec: AlarmSpec, channel: String): Notification.Builder {
    val icon = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
      .takeIf { it != 0 } ?: context.applicationInfo.icon
    return Notification.Builder(context, channel)
      .setSmallIcon(icon)
      .setContentTitle(spec.title)
      .setContentText(spec.body)
      .setStyle(Notification.BigTextStyle().bigText(spec.body))
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setShowWhen(true)
      .setWhen(System.currentTimeMillis())
      .addAction(Notification.Action.Builder(null, spec.took, action(context, spec, AlarmStore.ACTION_TOOK)).build())
      .addAction(Notification.Action.Builder(null, spec.later, action(context, spec, AlarmStore.ACTION_LATER)).build())
  }

  fun ring(context: Context, spec: AlarmSpec) {
    ensureChannels(context)
    val window = Intent(context, AlarmActivity::class.java)
      .setData(Uri.parse("esla-alarm://window/${Uri.encode(spec.id)}"))
      .putExtra(AlarmStore.EXTRA_SPEC, spec.toJson().toString())
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)
    val full = PendingIntent.getActivity(
      context, 0, window, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val notification = builder(context, spec, CHANNEL)
      .setCategory(Notification.CATEGORY_ALARM)
      // Экран выключен или заблокирован — окно во весь экран; человек в
      // телефоне — всплывающая карточка с теми же кнопками.
      .setFullScreenIntent(full, true)
      .setContentIntent(full)
      .build()
    // Звук и вибрация повторяются, пока человек не ответит. Уведомление при
    // этом обычное, не «постоянное»: приложения браслетов постоянные
    // уведомления на руку часто не передают.
    notification.flags = notification.flags or Notification.FLAG_INSISTENT
    manager(context).notify(tag(spec.id), NOTIFICATION_ID, notification)
    AlarmStore.scheduleQuiet(context, spec, RING_MS)
  }

  /** Звонит ли сейчас этот приём (а не просто висит тихим напоминанием). */
  private fun ringing(context: Context, id: String): Boolean =
    manager(context).activeNotifications.any {
      it.id == NOTIFICATION_ID && it.tag == tag(id) && it.notification.channelId == CHANNEL
    }

  /** Звонок отзвенел: то же напоминание остаётся на шторке, но молча. */
  fun quiet(context: Context, spec: AlarmSpec) {
    if (!ringing(context, spec.id)) return
    ensureChannels(context)
    val manager = manager(context)
    // Сначала снять: замена на месте не обязана остановить звук.
    manager.cancel(tag(spec.id), NOTIFICATION_ID)
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
    val open = launch?.let {
      PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
    val notification = builder(context, spec, QUIET_CHANNEL)
      .setContentIntent(open)
      .setAutoCancel(true)
      .build()
    manager.notify(tag(spec.id), NOTIFICATION_ID, notification)
    closeWindow(context, spec.id)
  }

  private fun closeWindow(context: Context, id: String) {
    context.sendBroadcast(
      Intent(AlarmStore.ACTION_CLOSE).setPackage(context.packageName).putExtra(AlarmStore.EXTRA_ID, tag(id)),
    )
  }

  fun silence(context: Context, id: String) {
    manager(context).cancel(tag(id), NOTIFICATION_ID)
    closeWindow(context, id)
  }

  /** Замолчать по всем приёмам, кроме ещё не отмеченных. */
  fun silenceExcept(context: Context, keep: Set<String>) {
    val manager = manager(context)
    manager.activeNotifications
      .filter { it.id == NOTIFICATION_ID && it.tag != null && it.tag !in keep && !it.tag.startsWith("test:") }
      .forEach {
        manager.cancel(it.tag, NOTIFICATION_ID)
        closeWindow(context, it.tag)
      }
  }
}
