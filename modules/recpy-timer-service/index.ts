// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { requireOptionalNativeModule } from 'expo'

/** What a card action carries: the timer, which button, and when it was tapped (epoch ms). */
export interface NativeTimerAction {
  timerId: string
  kind: 'minus1' | 'plus1' | 'done'
  at: number
}

export interface NativeTimerService {
  /** Replace the timers the service shows and rings with this list (JSON of `TimerCard[]`). Starts the service when a timer runs. */
  sync(cardsJson: string): void
  /** Stop the service, its cards and any ring. */
  stopAll(): void
  /** The actions tapped on a card while nobody listened (JSON of `NativeTimerAction[]`); each is returned once. */
  drainActions(): string
  addListener(event: 'onAction', listener: (action: NativeTimerAction) => void): { remove(): void }
}

/** The native timer service, or null where there is none (web, tests, a build without the module). */
export const nativeTimerService: NativeTimerService | null = requireOptionalNativeModule<NativeTimerService>('RecpyTimerService')
