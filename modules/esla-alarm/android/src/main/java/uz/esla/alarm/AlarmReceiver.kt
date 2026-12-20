package uz.esla.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.facebook.react.HeadlessJsTaskService

/** Что делать по кнопкам будильника — и из окна, и из шторки. */
object AlarmActions {
  /** Разбудить приложение без экрана: отметить приём и пересчитать напоминания. */
  private fun wakeApp(context: Context, spec: AlarmSpec) {
    try {
      context.startService(
        Intent(context, AlarmTaskService::class.java).putExtra("plannedAt", spec.plannedAt),
      )
      HeadlessJsTaskService.acquireWakeLockNow(context)
    } catch (e: Exception) {
      // Запуск из фона запрещён — приложение заберёт отметку само.
    }
  }

  fun took(context: Context, spec: AlarmSpec) {
    AlarmRinger.silence(context, spec.id)
    AlarmStore.cancelQuiet(context, spec)
    AlarmStore.dropPostponed(context, spec.id)
    // Пробный будильник ничего не отмечает.
    if (spec.plannedAt.isEmpty()) return
    // Сначала запись на телефоне, потом попытка разбудить приложение: если
    // система не даст запустить его сейчас, отметка дождётся следующего раза.
    AlarmStore.addPending(context, spec.plannedAt)
    wakeApp(context, spec)
  }

  fun later(context: Context, spec: AlarmSpec) {
    AlarmRinger.silence(context, spec.id)
    AlarmStore.cancelQuiet(context, spec)
    // Пробный звонок откладывать незачем.
    if (spec.plannedAt.isEmpty()) return
    AlarmStore.postpone(context, spec)
    // Приложение снимет повторы, которые пришлись бы раньше отложенного звонка.
    wakeApp(context, spec)
  }
}

class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      AlarmStore.ACTION_FIRE -> {
        val id = intent.getStringExtra(AlarmStore.EXTRA_ID) ?: return
        val spec = AlarmStore.find(context, id) ?: return
        AlarmRinger.ring(context, spec)
      }
      AlarmStore.ACTION_TOOK ->
        AlarmSpec.parse(intent.getStringExtra(AlarmStore.EXTRA_SPEC))?.let { AlarmActions.took(context, it) }
      AlarmStore.ACTION_LATER ->
        AlarmSpec.parse(intent.getStringExtra(AlarmStore.EXTRA_SPEC))?.let { AlarmActions.later(context, it) }
      AlarmStore.ACTION_QUIET ->
        AlarmSpec.parse(intent.getStringExtra(AlarmStore.EXTRA_SPEC))?.let { AlarmRinger.quiet(context, it) }
    }
  }
}

class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
      AlarmStore.rescheduleAll(context)
    }
  }
}
