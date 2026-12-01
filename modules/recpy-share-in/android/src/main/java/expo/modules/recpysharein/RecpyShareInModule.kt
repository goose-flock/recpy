// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

package expo.modules.recpysharein

import android.content.ComponentName
import android.content.Intent
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Receives text and links shared into Recpy from another app (`ACTION_SEND`, `text/plain`: `EXTRA_TEXT`, and
 * `EXTRA_SUBJECT` when given). The intent filter is in app.json. It decides nothing: JS (features/add/sharedText.ts)
 * turns a text that is a link into `{ url }` and anything else into `{ text }`, and Add does the rest.
 *
 * A share is handed over once: reading it removes the extras, because the activity keeps its intent.
 */
class RecpyShareInModule : Module() {
  /** A share that arrived while JS may not have been listening; `takePending` hands it over once. */
  @Volatile
  private var pending: Map<String, Any?>? = null

  override fun definition() = ModuleDefinition {
    Name("RecpyShareIn")
    Events("onShared")

    Function("takePending") { takePending() }

    // The system share sheet for a text, with Recpy's own screen left out: its share filter would otherwise offer Recpy as a target for its own list.
    Function("shareTextWithoutSelf") { message: String, title: String? -> shareText(message, title) }

    OnNewIntent { intent ->
      val read = read(intent)
      if (read != null) {
        clear(intent)
        pending = read
        sendEvent("onShared", emptyMap<String, Any?>())
      }
    }
  }

  private fun shareText(message: String, title: String?): Boolean {
    val activity = appContext.currentActivity ?: return false
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, message)
    if (!title.isNullOrEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, title)
    val chooser = Intent.createChooser(send, title)
    if (Build.VERSION.SDK_INT >= 24) {
      val self: ComponentName = activity.componentName
      chooser.putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, arrayOf(self))
    }
    activity.startActivity(chooser)
    return true
  }

  private fun takePending(): Map<String, Any?>? {
    val held = pending
    pending = null
    if (held != null) return held
    val intent = appContext.currentActivity?.intent ?: return null
    val read = read(intent) ?: return null
    clear(intent) // the activity keeps this intent; do not take it in twice
    return read
  }

  private fun read(intent: Intent): Map<String, Any?>? {
    if (intent.action != Intent.ACTION_SEND) return null
    val type = intent.type ?: return null
    if (!type.startsWith("text/")) return null
    val text = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
    val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim()?.takeIf { it.isNotEmpty() }
    if (text.isEmpty() && subject == null) return null
    return mapOf("text" to text, "subject" to subject)
  }

  private fun clear(intent: Intent) {
    intent.removeExtra(Intent.EXTRA_TEXT)
    intent.removeExtra(Intent.EXTRA_SUBJECT)
  }
}
