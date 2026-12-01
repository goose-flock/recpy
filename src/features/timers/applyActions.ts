// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/** Writing card actions (−1 min, +1 min, done) to the database. Pure over the repositories, so it is tested directly. */
import type { Repos } from '../../data/repo'
import { applyAction, orderActions } from './alertsCore'
import { acknowledgeTimers } from './timersState'
import type { TimerAction } from './timerTypes'

/** Apply the actions oldest first. Safe to call with an empty list. */
export async function applyTimerActions(repos: Repos, actions: readonly TimerAction[]): Promise<void> {
  for (const a of orderActions(actions)) {
    await repos.cook.expireDue(a.at) // a timer that ran out before the tap was ringing: +1 min restarts it from the tap
    const call = applyAction(await repos.cook.getTimer(a.timerId), a)
    if (call.call === 'extend') await repos.cook.extendTimer(call.timerId, call.addSec, call.at)
    else if (call.call === 'finishEarly') {
      await repos.cook.finishTimerEarly(call.timerId, call.at)
      acknowledgeTimers([call.timerId])
    } else if (call.call === 'acknowledge') acknowledgeTimers([call.timerId])
  }
}
