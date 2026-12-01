// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

package expo.modules.recpytimerservice

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The JS face of the timer service: `sync` hands over the cards, `stopAll` ends everything,
 * `drainActions` returns what was tapped on a card while nobody listened, and `onAction` fires for taps while JS listens.
 */
class RecpyTimerServiceModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("RecpyTimerService")
    Events("onAction")

    Function("sync") { cardsJson: String ->
      TimerEngine.sync(context, cardsJson, System.currentTimeMillis())
    }

    Function("stopAll") {
      TimerEngine.stopAll(context)
    }

    Function("drainActions") {
      TimerEngine.drain(context)
    }

    OnStartObserving("onAction") {
      TimerEngine.sink = { timerId, kind, at ->
        sendEvent("onAction", mapOf("timerId" to timerId, "kind" to kind, "at" to at.toDouble()))
      }
    }

    OnStopObserving("onAction") {
      TimerEngine.sink = null
    }

    OnDestroy {
      TimerEngine.sink = null
    }
  }
}
