// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

package expo.modules.recpytimerservice

import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

/** One timer as the service knows it. Times are epoch milliseconds; `endsAt` is 0 while paused. */
data class TimerState(
  val id: String,
  val recipeId: String,
  val recipeTitle: String,
  val label: String,
  val line: String,
  val then: String,
  var status: String, // running | paused | done
  var endsAt: Long,
  var remainingSec: Int,
  var durationSec: Int,
  /** The ring for this end time has been started (or deliberately skipped); never ring twice. */
  var rung: Boolean,
) {
  fun toJson(): JSONObject = JSONObject()
    .put("id", id).put("recipeId", recipeId).put("recipeTitle", recipeTitle).put("label", label).put("line", line)
    .put("then", then).put("status", status).put("endsAt", endsAt).put("remainingSec", remainingSec)
    .put("durationSec", durationSec).put("rung", rung)

  companion object {
    fun fromJson(o: JSONObject) = TimerState(
      id = o.getString("id"), recipeId = o.optString("recipeId"), recipeTitle = o.optString("recipeTitle"),
      label = o.optString("label"), line = o.optString("line"), then = o.optString("then"),
      status = o.optString("status", "running"), endsAt = o.optLong("endsAt", 0L), remainingSec = o.optInt("remainingSec", 0),
      durationSec = o.optInt("durationSec", 0), rung = o.optBoolean("rung", false),
    )
  }
}

/**
 * The timers and the action queue, kept in SharedPreferences so the service and the app see the same list and a
 * restarted process loses nothing. JS owns the list (`sync` replaces it); card actions change it here first so the card
 * and the ring answer at once, then travel to JS: as an event while JS listens, else through the queue.
 */
object TimerEngine {
  const val TAG = "RecpyTimer"
  private const val PREFS = "recpy_timer_service"
  private const val KEY_TIMERS = "timers"
  private const val KEY_ACTIONS = "actions"

  /** Set while JS observes `onAction`; null otherwise. Called with (timerId, kind, at). */
  @Volatile
  var sink: ((String, String, Long) -> Unit)? = null

  private val lock = Any()

  private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun load(ctx: Context): MutableList<TimerState> = synchronized(lock) {
    val raw = prefs(ctx).getString(KEY_TIMERS, null) ?: return mutableListOf()
    try {
      val arr = JSONArray(raw)
      MutableList(arr.length()) { TimerState.fromJson(arr.getJSONObject(it)) }
    } catch (e: Exception) {
      mutableListOf()
    }
  }

  fun save(ctx: Context, list: List<TimerState>) = synchronized(lock) {
    val arr = JSONArray()
    list.forEach { arr.put(it.toJson()) }
    prefs(ctx).edit().putString(KEY_TIMERS, arr.toString()).apply()
  }

  /** Replace the list with what JS sent (JSON of TimerCard[]); keep "already rang" for a timer whose end time did not move. */
  fun sync(ctx: Context, cardsJson: String, now: Long) {
    val old = load(ctx).associateBy { it.id }
    val arr = JSONArray(cardsJson)
    val next = ArrayList<TimerState>(arr.length())
    for (i in 0 until arr.length()) {
      val c = arr.getJSONObject(i)
      val status = c.optString("status", "running")
      val endsAt = if (c.isNull("endsAtMs")) 0L else c.optLong("endsAtMs", 0L)
      val t = TimerState(
        id = c.getString("timerId"), recipeId = c.optString("recipeId"), recipeTitle = c.optString("recipeTitle"),
        label = c.optString("label"), line = c.optString("line"), then = c.optString("then"), status = status,
        endsAt = endsAt, remainingSec = c.optInt("remainingSec", 0), durationSec = c.optInt("durationSec", 0), rung = false,
      )
      val o = old[t.id]
      if (o != null && (o.endsAt == t.endsAt || (o.status == "done" && t.status == "done"))) t.rung = o.rung
      // a timer that ran out long ago (the app was away) is not rung now
      if (t.status == "done" && t.endsAt > 0 && now - t.endsAt > RECENT_MS) t.rung = true
      next.add(t)
    }
    save(ctx, next)
    Log.i(TAG, "sync: ${next.size} timer(s) ${next.joinToString { "${it.label}:${it.status}@${it.endsAt}" }}")
    if (next.isEmpty()) stopService(ctx) else startService(ctx)
  }

  /** An action tapped on a card: change the list now, then tell JS. */
  fun onAction(ctx: Context, timerId: String, kind: String, at: Long) {
    val list = load(ctx)
    val t = list.firstOrNull { it.id == timerId } ?: return
    var remove = false
    when (kind) {
      "plus1" -> when (t.status) {
        "running" -> { t.endsAt += 60_000; t.durationSec += 60 }
        "paused" -> { t.remainingSec += 60; t.durationSec += 60 }
        "done" -> { t.status = "running"; t.endsAt = at + 60_000; t.remainingSec = 0; t.durationSec += 60; t.rung = false }
      }
      "minus1" -> when (t.status) {
        "running" -> if ((t.endsAt - at) / 1000 > MINUS_FLOOR_SEC) { t.endsAt -= 60_000; t.durationSec -= 60 }
        "paused" -> if (t.remainingSec > MINUS_FLOOR_SEC) { t.remainingSec -= 60; t.durationSec -= 60 }
      }
      "done" -> remove = true
    }
    if (remove) list.remove(t)
    save(ctx, list)
    Log.i(TAG, "action $kind on ${t.label} at $at")
    val s = sink
    if (s != null) s(timerId, kind, at) else queue(ctx, timerId, kind, at)
  }

  private fun queue(ctx: Context, timerId: String, kind: String, at: Long) = synchronized(lock) {
    val p = prefs(ctx)
    val arr = try { JSONArray(p.getString(KEY_ACTIONS, "[]")) } catch (e: Exception) { JSONArray() }
    arr.put(JSONObject().put("timerId", timerId).put("kind", kind).put("at", at))
    p.edit().putString(KEY_ACTIONS, arr.toString()).apply()
  }

  /** The queued actions as JSON, once. */
  fun drain(ctx: Context): String = synchronized(lock) {
    val p = prefs(ctx)
    val raw = p.getString(KEY_ACTIONS, "[]") ?: "[]"
    p.edit().remove(KEY_ACTIONS).apply()
    raw
  }

  fun stopAll(ctx: Context) {
    save(ctx, emptyList())
    stopService(ctx)
  }

  private fun startService(ctx: Context) {
    try {
      ContextCompat.startForegroundService(ctx, Intent(ctx, RecpyTimerService::class.java).setAction(RecpyTimerService.ACTION_REFRESH))
    } catch (e: Exception) {
      // started while the app is not in the foreground: the system refuses; the running service (if any) picks the list up on its next tick
      Log.w(TAG, "could not start the service: ${e.message}")
    }
  }

  private fun stopService(ctx: Context) {
    // a refresh with an empty list makes the service remove its cards and stop itself; if it is not running there is nothing to do
    if (!RecpyTimerService.running) return
    try {
      ctx.startService(Intent(ctx, RecpyTimerService::class.java).setAction(RecpyTimerService.ACTION_REFRESH))
    } catch (e: Exception) {
      // not running, and the app may not start it from here: nothing to stop
    }
  }

  const val RECENT_MS = 60_000L
  const val MINUS_FLOOR_SEC = 60
}
