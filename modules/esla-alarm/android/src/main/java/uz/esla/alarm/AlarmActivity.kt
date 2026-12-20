package uz.esla.alarm

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Space
import android.widget.TextView
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Окно будильника поверх экрана блокировки.
 *
 * Отдельное окно, а не само приложение: поверх блокировки показывается только
 * «пора принять лекарство» и две кнопки. Остальное приложение — лекарства,
 * история, близкие — без разблокировки телефона не открывается.
 */
class AlarmActivity : Activity() {
  private val ink = Color.parseColor("#3B2D43")
  private val paper = Color.parseColor("#F7EEE4")
  private val plum = Color.parseColor("#5A2050")

  private val handler = Handler(Looper.getMainLooper())
  private var shownId: String? = null

  /** На приём ответили в другом месте (шторка, приложение) или звонок отзвенел. */
  private val closer = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      val id = intent.getStringExtra(AlarmStore.EXTRA_ID)
      if (id == null || id == shownId) finish()
    }
  }

  private fun dp(value: Int): Int =
    TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value.toFloat(), resources.displayMetrics).toInt()

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
      )
    }
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    val filter = IntentFilter(AlarmStore.ACTION_CLOSE)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      registerReceiver(closer, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      @Suppress("UnspecifiedRegisterReceiverFlag")
      registerReceiver(closer, filter)
    }
    showSafely(intent)
  }

  /**
   * Окно не открылось — закрываемся молча: звонок и карточка с теми же
   * кнопками на шторке остаются, а падение окна уронило бы всё приложение.
   */
  private fun showSafely(intent: Intent?) {
    try {
      show(intent)
    } catch (e: Exception) {
      finish()
    }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    showSafely(intent)
  }

  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null)
    try {
      unregisterReceiver(closer)
    } catch (e: Exception) {
      // Не был зарегистрирован — снимать нечего.
    }
    super.onDestroy()
  }

  private fun text(value: String, size: Float, bold: Boolean): TextView = TextView(this).apply {
    text = value
    setTextColor(ink)
    setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
    gravity = Gravity.CENTER
    if (bold) setTypeface(typeface, Typeface.BOLD)
  }

  private fun button(label: String, filled: Boolean, onPress: () -> Unit): TextView = TextView(this).apply {
    text = label
    gravity = Gravity.CENTER
    setTextSize(TypedValue.COMPLEX_UNIT_SP, if (filled) 26f else 22f)
    setTypeface(typeface, Typeface.BOLD)
    setTextColor(if (filled) Color.WHITE else ink)
    background = GradientDrawable().apply {
      cornerRadius = dp(28).toFloat()
      if (filled) setColor(plum) else {
        setColor(Color.parseColor("#FFF9F3"))
        setStroke(dp(2), Color.parseColor("#8F857C"))
      }
    }
    setPadding(dp(16), dp(12), dp(16), dp(12))
    minimumHeight = dp(if (filled) 96 else 72)
    isClickable = true
    isFocusable = true
    setOnClickListener { onPress() }
  }

  /**
   * Фон светлый: часы и значки телефона наверху должны быть тёмными.
   *
   * Только после setContentView — до него у окна ещё нет содержимого, и
   * обращение к управлению полосами роняет окно. И в любом случае это
   * украшение: его сбой не должен стоить человеку будильника.
   */
  private fun darkStatusIcons() {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        val light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or
          WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        window.decorView.windowInsetsController?.setSystemBarsAppearance(light, light)
      } else {
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
      }
    } catch (e: Exception) {
      // Значки останутся светлыми — будильник важнее.
    }
  }

  private fun show(intent: Intent?) {
    val spec = AlarmSpec.parse(intent?.getStringExtra(AlarmStore.EXTRA_SPEC))
    if (spec == null) {
      finish()
      return
    }
    shownId = spec.id.removeSuffix(AlarmStore.LATER_SUFFIX)
    // Экран не горит вечно: когда звонок отзвенел, окно уходит вместе с ним.
    handler.removeCallbacksAndMessages(null)
    handler.postDelayed({ finish() }, AlarmRinger.RING_MS)

    val side = dp(28)
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setBackgroundColor(paper)
      setPadding(side, dp(72), side, dp(48))
      // Часы и полоса навигации телефона не должны лечь поверх текста и кнопок.
      setOnApplyWindowInsetsListener { view, insets ->
        val top: Int
        val bottom: Int
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          val bars = insets.getInsets(WindowInsets.Type.systemBars())
          top = bars.top
          bottom = bars.bottom
        } else {
          @Suppress("DEPRECATION")
          top = insets.systemWindowInsetTop
          @Suppress("DEPRECATION")
          bottom = insets.systemWindowInsetBottom
        }
        view.setPadding(side, dp(40) + top, side, dp(24) + bottom)
        insets
      }
    }
    val wide = LinearLayout.LayoutParams.MATCH_PARENT
    val wrap = LinearLayout.LayoutParams.WRAP_CONTENT
    val time = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date())
    root.addView(text(time, 76f, true), LinearLayout.LayoutParams(wide, wrap))
    root.addView(Space(this), LinearLayout.LayoutParams(1, dp(20)))
    root.addView(text(spec.title, 30f, true), LinearLayout.LayoutParams(wide, wrap))
    root.addView(Space(this), LinearLayout.LayoutParams(1, dp(12)))
    // Лекарств может быть много: список прокручивается, кнопки остаются на месте.
    val scroll = ScrollView(this).apply {
      isFillViewport = false
      addView(text(spec.body, 26f, false), LinearLayout.LayoutParams(wide, wrap))
    }
    root.addView(scroll, LinearLayout.LayoutParams(wide, 0, 1f))
    root.addView(Space(this), LinearLayout.LayoutParams(1, dp(16)))
    root.addView(
      button(spec.took, true) {
        AlarmActions.took(applicationContext, spec)
        finish()
      },
      LinearLayout.LayoutParams(wide, wrap),
    )
    root.addView(Space(this), LinearLayout.LayoutParams(1, dp(16)))
    root.addView(
      button(spec.later, false) {
        AlarmActions.later(applicationContext, spec)
        finish()
      },
      LinearLayout.LayoutParams(wide, wrap),
    )
    setContentView(root)
    darkStatusIcons()
  }
}
