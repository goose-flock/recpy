// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

package expo.modules.recpytimerservice

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.Ringtone
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log
import android.widget.RemoteViews
import androidx.core.app.NotificationCompat
import kotlin.math.abs

/**
 * The cooking timers while Recpy is closed: a foreground service of type specialUse that shows one
 * card per timer, answers the three card actions at once, and rings at `endsAt`. A partial wake lock is held only while
 * a timer runs. It stops when nothing runs or rings.
 */
class RecpyTimerService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var wake: PowerManager.WakeLock? = null
  private var ringtone: Ringtone? = null
  private var ringEndsAt = 0L
  private var foregroundId = -1

  private val tickRunnable = Runnable { tick() }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    running = true
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // the system wants startForeground within seconds of startForegroundService, whatever the list holds
    ensureChannels()
    if (foregroundId == -1) enterForeground()
    val ctx = applicationContext
    val id = intent?.getStringExtra(EXTRA_ID)
    when (intent?.action) {
      ACTION_MINUS -> if (id != null) TimerEngine.onAction(ctx, id, "minus1", System.currentTimeMillis())
      ACTION_PLUS -> if (id != null) TimerEngine.onAction(ctx, id, "plus1", System.currentTimeMillis())
      ACTION_DONE -> if (id != null) TimerEngine.onAction(ctx, id, "done", System.currentTimeMillis())
    }
    tick()
    return START_STICKY
  }

  override fun onDestroy() {
    running = false
    handler.removeCallbacks(tickRunnable)
    stopRing()
    releaseWake()
    super.onDestroy()
  }

  /** A bare foreground notification so the start never fails; the first tick replaces it with a card. */
  private fun enterForeground() {
    val n = NotificationCompat.Builder(this, CHANNEL_LIVE)
      .setSmallIcon(smallIcon()).setContentTitle("Recpy").setContentText("Timers").setOngoing(true).setSilent(true).build()
    startForegroundCompat(FG_ID, n)
    foregroundId = FG_ID
  }

  private fun startForegroundCompat(id: Int, n: Notification) {
    if (Build.VERSION.SDK_INT >= 34) startForeground(id, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE) else startForeground(id, n)
  }

  private fun tick() {
    handler.removeCallbacks(tickRunnable)
    val ctx = applicationContext
    val now = System.currentTimeMillis()
    val timers = TimerEngine.load(ctx)

    // timers whose time came: done, and ring
    var changed = false
    for (t in timers) {
      if (t.status == "running" && t.endsAt <= now) {
        t.status = "done"
        t.remainingSec = 0
        changed = true
      }
    }
    var ringing: TimerState? = null
    for (t in timers) {
      if (t.status == "done" && !t.rung) {
        t.rung = true
        changed = true
        Log.i(TimerEngine.TAG, "ring ${t.label} endsAt=${t.endsAt} now=$now late=${now - t.endsAt}ms")
        if (now - t.endsAt <= TimerEngine.RECENT_MS) ringing = t
      }
    }
    if (changed) TimerEngine.save(ctx, timers)
    if (ringing != null) startRing(now)
    if (ringEndsAt in 1..now) stopRing()

    val live = timers.filter { it.status == "running" || it.status == "paused" }
    val done = timers.filter { it.status == "done" }
    // STOP (or opening Recpy) removed the timer that was ringing: the sound stops with it
    if (done.isEmpty()) stopRing()
    val wantsWake = timers.any { it.status == "running" }
    if (wantsWake) acquireWake() else releaseWake()

    if (timers.isEmpty()) {
      removeAllOurNotifications()
      stopRing()
      stopForeground(STOP_FOREGROUND_REMOVE)
      foregroundId = -1
      stopSelf()
      return
    }

    render(live, done, now, ringing)

    val ringActive = ringEndsAt > now
    if (live.isEmpty() && !ringActive) {
      // nothing runs or rings: the ring notification (if any) stays as a plain notification, the service ends
      stopForeground(STOP_FOREGROUND_DETACH)
      foregroundId = -1
      stopSelf()
      return
    }

    // next wake-up: the next end time, the 15 s progress refresh, the end of the ring
    var next = now + PROGRESS_MS
    for (t in live) if (t.status == "running") next = minOf(next, t.endsAt)
    if (ringActive) next = minOf(next, ringEndsAt)
    handler.postDelayed(tickRunnable, maxOf(250L, next - now))
  }

  // ── notifications ─────────────────────────────────────────────────────────

  private fun render(live: List<TimerState>, done: List<TimerState>, now: Long, justRang: TimerState?) {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val wanted = HashSet<Int>()
    val ordered = live + done
    ordered.forEachIndexed { index, t ->
      val primary = index == 0
      val id = if (primary) FG_ID else idFor(t.id)
      wanted.add(id)
      val n = if (t.status == "done") ringNotification(t, alert = t === justRang) else cardNotification(t, now)
      if (primary) {
        if (t.status == "done" && live.isEmpty() && ringEndsAt <= now) nm.notify(id, n) else startForegroundCompat(id, n)
        foregroundId = id
      } else nm.notify(id, n)
    }
    // anything of ours that is no longer wanted goes
    for (a in nm.activeNotifications) if (a.id == FG_ID || a.id in ID_BASE until ID_BASE + ID_SPAN) if (a.id !in wanted) nm.cancel(a.id)
  }

  private fun removeAllOurNotifications() {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    for (a in nm.activeNotifications) if (a.id == FG_ID || a.id in ID_BASE until ID_BASE + ID_SPAN) nm.cancel(a.id)
  }

  private fun idFor(timerId: String): Int = ID_BASE + abs(timerId.hashCode() % ID_SPAN)

  private fun tapIntent(recipeId: String): PendingIntent {
    val open = Intent(Intent.ACTION_VIEW, Uri.parse("recpy://cook/${Uri.encode(recipeId)}"))
      .setPackage(packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun actionIntent(action: String, t: TimerState): PendingIntent {
    val i = Intent(this, RecpyTimerService::class.java).setAction(action).putExtra(EXTRA_ID, t.id)
    return PendingIntent.getService(this, idFor(t.id) * 4 + (action.hashCode() and 3), i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun clockText(sec: Int): String {
    val s = maxOf(0, sec)
    val h = s / 3600
    val m = (s % 3600) / 60
    val r = s % 60
    return if (h > 0) String.format("%d:%02d:%02d", h, m, r) else String.format("%d:%02d", m, r)
  }

  private fun fillClock(rv: RemoteViews, t: TimerState, now: Long) {
    if (t.status == "running") {
      rv.setViewVisibility(R.id.clock, android.view.View.VISIBLE)
      rv.setViewVisibility(R.id.clock_static, android.view.View.GONE)
      rv.setChronometerCountDown(R.id.clock, true)
      rv.setChronometer(R.id.clock, SystemClock.elapsedRealtime() + (t.endsAt - now), null, true)
    } else {
      rv.setViewVisibility(R.id.clock, android.view.View.GONE)
      rv.setViewVisibility(R.id.clock_static, android.view.View.VISIBLE)
      rv.setTextViewText(R.id.clock_static, clockText(if (t.status == "paused") t.remainingSec else 0))
    }
  }

  /** One card per running or paused timer: collapsed (label, line, countdown) and expanded (big countdown, draining bar, "Then:"). */
  private fun cardNotification(t: TimerState, now: Long): Notification {
    val small = RemoteViews(packageName, R.layout.recpy_timer_collapsed)
    small.setTextViewText(R.id.label, t.label)
    small.setTextViewText(R.id.line, t.line)
    fillClock(small, t, now)
    val big = RemoteViews(packageName, R.layout.recpy_timer_expanded)
    big.setTextViewText(R.id.label, if (t.status == "paused") "${t.label} · paused" else t.label)
    fillClock(big, t, now)
    val left = if (t.status == "running") maxOf(0, ((t.endsAt - now) / 1000).toInt()) else t.remainingSec
    big.setProgressBar(R.id.progress, maxOf(1, t.durationSec), minOf(left, maxOf(1, t.durationSec)), false)
    big.setTextViewText(R.id.then, if (t.then.isEmpty()) "" else "Then: ${t.then.replaceFirstChar { it.lowercase() }}")

    return NotificationCompat.Builder(this, CHANNEL_LIVE)
      .setSmallIcon(smallIcon())
      .setSubText(t.recipeTitle)
      .setColor(BRAND_VIOLET)
      .setStyle(NotificationCompat.DecoratedCustomViewStyle())
      .setCustomContentView(small)
      .setCustomBigContentView(big)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setShowWhen(false)
      .setCategory(NotificationCompat.CATEGORY_PROGRESS)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setContentIntent(tapIntent(t.recipeId))
      .addAction(0, "−1 MIN", actionIntent(ACTION_MINUS, t))
      .addAction(0, "+1 MIN", actionIntent(ACTION_PLUS, t))
      .addAction(0, "DONE", actionIntent(ACTION_DONE, t))
      .build()
  }

  /** The ring: high importance, alarm category, Stop. The sound itself is `startRing`. */
  private fun ringNotification(t: TimerState, alert: Boolean): Notification {
    return NotificationCompat.Builder(this, CHANNEL_RING)
      .setSmallIcon(smallIcon())
      .setContentTitle("${t.label} · done")
      .setContentText(if (t.then.isEmpty()) t.recipeTitle else "Then: ${t.then.replaceFirstChar { it.lowercase() }}")
      .setSubText(t.recipeTitle)
      .setColor(BRAND_VIOLET)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOnlyAlertOnce(!alert)
      .setAutoCancel(true)
      .setContentIntent(tapIntent(t.recipeId))
      .addAction(0, "STOP", actionIntent(ACTION_DONE, t))
      .addAction(0, "+1 MIN", actionIntent(ACTION_PLUS, t))
      .build()
  }

  /** The flock cutout silhouette (white, written at prebuild by @goose/app-icons); falls back to the app icon if the drawable is missing. */
  private fun smallIcon(): Int {
    val id = resources.getIdentifier("ic_stat_flock", "drawable", packageName)
    return if (id != 0) id else applicationInfo.icon
  }

  private fun ensureChannels() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(CHANNEL_LIVE_OLD) != null) nm.deleteNotificationChannel(CHANNEL_LIVE_OLD)
    if (nm.getNotificationChannel(CHANNEL_LIVE) == null) {
      // default importance, no sound, no vibration: the live timer sits with the alerting notifications, not under "Silent"
      val ch = NotificationChannel(CHANNEL_LIVE, "Cooking timers", NotificationManager.IMPORTANCE_DEFAULT)
      ch.setShowBadge(false)
      ch.enableVibration(false)
      ch.setSound(null, null)
      ch.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      nm.createNotificationChannel(ch)
    }
    if (nm.getNotificationChannel(CHANNEL_RING) == null) {
      // the sound and the vibration are played by the service (alarm audio attributes) so they can repeat for 60 s
      val ch = NotificationChannel(CHANNEL_RING, "Timer ring", NotificationManager.IMPORTANCE_HIGH)
      ch.setShowBadge(false)
      ch.enableVibration(false)
      ch.setSound(null, null)
      ch.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      nm.createNotificationChannel(ch)
    }
  }

  // ── the ring ──────────────────────────────────────────────────────────────

  private fun startRing(now: Long) {
    ringEndsAt = now + RING_MS
    if (ringtone?.isPlaying == true) return
    try {
      val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM) ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
      val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
      ringtone = RingtoneManager.getRingtone(applicationContext, uri)?.also {
        it.audioAttributes = attrs
        if (Build.VERSION.SDK_INT >= 28) it.isLooping = true
        it.play()
      }
      vibrate(attrs)
    } catch (e: Exception) {
      Log.w(TimerEngine.TAG, "ring failed: ${e.message}")
    }
  }

  @Suppress("DEPRECATION")
  private fun vibrate(attrs: AudioAttributes) {
    try {
      val v = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator ?: return
      if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 600, 400), 0), attrs)
      else v.vibrate(longArrayOf(0, 600, 400), 0)
    } catch (e: Exception) {
      // no vibrator: the sound is enough
    }
  }

  private fun stopRing() {
    ringEndsAt = 0
    try {
      ringtone?.stop()
    } catch (e: Exception) {
      // already stopped
    }
    ringtone = null
    try {
      (getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator)?.cancel()
    } catch (e: Exception) {
      // no vibrator
    }
  }

  // ── the wake lock ─────────────────────────────────────────────────────────

  private fun acquireWake() {
    if (wake?.isHeld == true) return
    val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
    wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "recpy:cook-timer").also {
      it.setReferenceCounted(false)
      it.acquire(MAX_WAKE_MS)
    }
  }

  private fun releaseWake() {
    try {
      if (wake?.isHeld == true) wake?.release()
    } catch (e: Exception) {
      // already released
    }
    wake = null
  }

  companion object {
    /** True while an instance of the service exists in this process. */
    @Volatile
    var running = false

    const val ACTION_REFRESH = "eu.gooseapps.flock.recpy.timer.REFRESH"
    const val ACTION_MINUS = "eu.gooseapps.flock.recpy.timer.MINUS"
    const val ACTION_PLUS = "eu.gooseapps.flock.recpy.timer.PLUS"
    const val ACTION_DONE = "eu.gooseapps.flock.recpy.timer.DONE"
    const val EXTRA_ID = "timerId"
    // v2: a channel keeps the importance it was created with, so raising it from low (the "Silent" section) needs a new id
    const val CHANNEL_LIVE = "cook-timer-live-2"
    const val CHANNEL_LIVE_OLD = "cook-timer-live"
    const val BRAND_VIOLET = 0xFF8900FF.toInt()
    const val CHANNEL_RING = "cook-timer-ring"
    const val FG_ID = 4720
    const val ID_BASE = 10_000
    const val ID_SPAN = 9_000
    const val RING_MS = 60_000L
    const val PROGRESS_MS = 15_000L
    /** A cooking timer is never longer than this; the lock cannot be held forever by a bug. */
    const val MAX_WAKE_MS = 6L * 3_600_000L
  }
}
