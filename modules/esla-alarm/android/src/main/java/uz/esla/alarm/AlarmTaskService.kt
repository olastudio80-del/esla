package uz.esla.alarm

import android.content.Intent
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/**
 * Будит JavaScript без экрана: «Принял» в окне будильника должно отметить
 * приём, остановить повторы и сообщить близким — а это умеет только приложение.
 */
class AlarmTaskService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? {
    val extras = intent?.extras ?: return null
    return HeadlessJsTaskConfig("EslaAlarmAction", Arguments.fromBundle(extras), 60_000, true)
  }
}
