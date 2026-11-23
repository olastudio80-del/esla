package uz.esla.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/** Один будильник: когда звонить и что показать. Строки готовит приложение — на языке человека. */
data class AlarmSpec(
  val id: String,
  val at: Long,
  val title: String,
  val body: String,
  val took: String,
  val later: String,
  /** Плановое время приёма — по нему приложение отмечает «принял». */
  val plannedAt: String,
) {
  fun toJson(): JSONObject = JSONObject()
    .put("id", id).put("at", at).put("title", title).put("body", body)
    .put("took", took).put("later", later).put("plannedAt", plannedAt)

  companion object {
    fun fromJson(json: JSONObject) = AlarmSpec(
      id = json.optString("id"),
      at = json.optLong("at"),
      title = json.optString("title"),
      body = json.optString("body"),
      took = json.optString("took"),
      later = json.optString("later"),
      plannedAt = json.optString("plannedAt"),
    )

    fun parse(text: String?): AlarmSpec? = try {
      if (text.isNullOrEmpty()) null else fromJson(JSONObject(text))
    } catch (e: Exception) {
      null
    }
  }
}

/**
 * Расписание будильников. Хранится на телефоне само по себе, без приложения:
 * после перезагрузки телефон забывает все будильники, а JavaScript в этот
 * момент не выполняется — ставить их заново приходится отсюда.
 */
object AlarmStore {
  private const val PREFS = "esla_alarm"
  private const val KEY_ALARMS = "alarms"
  private const val KEY_PENDING = "pending_took"
  const val ACTION_FIRE = "uz.esla.alarm.FIRE"
  const val ACTION_TOOK = "uz.esla.alarm.TOOK"
  const val ACTION_LATER = "uz.esla.alarm.LATER"
  /** Звонок отзвенел своё: оставить напоминание на шторке, но уже без звука. */
  const val ACTION_QUIET = "uz.esla.alarm.QUIET"
  /** Закрыть окно будильника: на него ответили в другом месте. */
  const val ACTION_CLOSE = "uz.esla.alarm.CLOSE"
  const val EXTRA_ID = "id"
  const val EXTRA_SPEC = "spec"
  const val LATER_SUFFIX = "#later"
  /** Пробный будильник с экрана настройки: пересборка расписания его не снимает. */
  private const val TEST_PREFIX = "test:"
  private const val LATER_MS = 10 * 60 * 1000L

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun load(context: Context): List<AlarmSpec> = try {
    val array = JSONArray(prefs(context).getString(KEY_ALARMS, "[]"))
    (0 until array.length()).map { AlarmSpec.fromJson(array.getJSONObject(it)) }
  } catch (e: Exception) {
    emptyList()
  }

  private fun save(context: Context, alarms: List<AlarmSpec>) {
    val array = JSONArray()
    alarms.forEach { array.put(it.toJson()) }
    prefs(context).edit().putString(KEY_ALARMS, array.toString()).apply()
  }

  fun find(context: Context, id: String): AlarmSpec? = load(context).firstOrNull { it.id == id }

  private fun firePending(context: Context, id: String): PendingIntent {
    val intent = Intent(context, AlarmReceiver::class.java)
      .setAction(ACTION_FIRE)
      // Разные данные — разные PendingIntent: иначе все будильники слились бы в один.
      .setData(Uri.parse("esla-alarm://fire/${Uri.encode(id)}"))
      .putExtra(EXTRA_ID, id)
    return PendingIntent.getBroadcast(
      context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun showPending(context: Context): PendingIntent? {
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
    return PendingIntent.getActivity(
      context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun schedule(context: Context, spec: AlarmSpec) {
    val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val operation = firePending(context, spec.id)
    val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()
    if (exact) {
      // Тот же способ, что у системных часов: его телефон не переносит ради батареи.
      manager.setAlarmClock(AlarmManager.AlarmClockInfo(spec.at, showPending(context)), operation)
    } else {
      manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, spec.at, operation)
    }
  }

  private fun cancel(context: Context, id: String) {
    val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    manager.cancel(firePending(context, id))
  }

  /**
   * Заменить расписание тем, что прислало приложение.
   *
   * due — приёмы, время которых уже прошло, но они ещё не отмечены: для них
   * сохраняются отложенные «через 10 минут», о которых приложение не знает.
   */
  fun replace(context: Context, next: List<AlarmSpec>, due: Set<String>) {
    val now = System.currentTimeMillis()
    val previous = load(context)
    previous.forEach { cancel(context, it.id) }
    val wanted = next.filter { it.at > now }
    val alive = wanted.map { it.id }.toSet() + due
    val postponed = previous.filter {
      it.id.endsWith(LATER_SUFFIX) && it.at > now && it.id.removeSuffix(LATER_SUFFIX) in alive
    }
    val tests = previous.filter { it.id.startsWith(TEST_PREFIX) && it.at > now }
    val all = wanted + postponed + tests
    save(context, all)
    all.forEach { schedule(context, it) }
  }

  /** «Напомнить через 10 минут» — прямо отсюда, приложение для этого не нужно. */
  fun postpone(context: Context, spec: AlarmSpec) {
    val base = spec.id.removeSuffix(LATER_SUFFIX)
    val later = spec.copy(id = base + LATER_SUFFIX, at = System.currentTimeMillis() + LATER_MS)
    cancel(context, later.id)
    save(context, load(context).filter { it.id != later.id } + later)
    schedule(context, later)
  }

  /** Поставить один будильник, не трогая остальные, — для пробы. */
  fun add(context: Context, spec: AlarmSpec) {
    cancel(context, spec.id)
    save(context, load(context).filter { it.id != spec.id } + spec)
    schedule(context, spec)
  }

  /** Снять отложенный звонок: приём отметили раньше, чем он успел прозвенеть. */
  fun dropPostponed(context: Context, id: String) {
    val later = id.removeSuffix(LATER_SUFFIX) + LATER_SUFFIX
    cancel(context, later)
    save(context, load(context).filter { it.id != later })
  }

  /** Какие приёмы человек отложил и до какого момента — чтобы не напоминать раньше. */
  fun postponed(context: Context): Map<String, Double> {
    val now = System.currentTimeMillis()
    return load(context)
      .filter { it.id.endsWith(LATER_SUFFIX) && it.at > now }
      .associate { it.id.removeSuffix(LATER_SUFFIX) to it.at.toDouble() }
  }

  /** Сколько будильников стоит впереди. */
  fun count(context: Context): Int {
    val now = System.currentTimeMillis()
    return load(context).count { it.at > now }
  }

  private fun quietPending(context: Context, spec: AlarmSpec): PendingIntent {
    val base = spec.id.removeSuffix(LATER_SUFFIX)
    val intent = Intent(context, AlarmReceiver::class.java)
      .setAction(ACTION_QUIET)
      .setData(Uri.parse("esla-alarm://quiet/${Uri.encode(base)}"))
      .putExtra(EXTRA_SPEC, spec.toJson().toString())
    return PendingIntent.getBroadcast(
      context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  /** Через сколько звонок сам станет тихим напоминанием на шторке. */
  fun scheduleQuiet(context: Context, spec: AlarmSpec, afterMs: Long) {
    val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val at = System.currentTimeMillis() + afterMs
    val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()
    if (exact) manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, quietPending(context, spec))
    else manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, quietPending(context, spec))
  }

  fun cancelQuiet(context: Context, spec: AlarmSpec) {
    val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    manager.cancel(quietPending(context, spec))
  }

  /** После перезагрузки или обновления приложения: поставить всё, что ещё впереди. */
  fun rescheduleAll(context: Context) {
    val now = System.currentTimeMillis()
    val future = load(context).filter { it.at > now }
    save(context, future)
    future.forEach { schedule(context, it) }
  }

  /**
   * «Принял», нажатое в окне будильника. Копится здесь на случай, если
   * приложение не удалось разбудить: оно заберёт список при первой же
   * возможности, и отметка не потеряется.
   */
  fun addPending(context: Context, plannedAt: String) {
    val set = prefs(context).getStringSet(KEY_PENDING, emptySet())!!.toMutableSet()
    set.add(plannedAt)
    prefs(context).edit().putStringSet(KEY_PENDING, set).apply()
  }

  fun takePending(context: Context): List<String> {
    val set = prefs(context).getStringSet(KEY_PENDING, emptySet())!!.toList()
    if (set.isNotEmpty()) prefs(context).edit().remove(KEY_PENDING).apply()
    return set
  }
}
