// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { requireOptionalNativeModule } from 'expo';

/** What another app shared into Recpy (Android `ACTION_SEND`, `text/plain`). */
export interface SharedIntent {
  /** `EXTRA_TEXT`: the link or the text. */
  text: string;
  /** `EXTRA_SUBJECT`, when the sender gave one (a browser gives the page title). */
  subject: string | null;
}

interface Native {
  /** The share waiting (cold start, or one that arrived before JS listened), once. */
  takePending(): SharedIntent | null;
  /** Android's share sheet for a text without Recpy among the targets; false when there is no activity to show it. */
  shareTextWithoutSelf(message: string, title: string | null): boolean;
  /** `onShared` fires when a share arrives while the app runs; call `takePending` then. */
  addListener(event: 'onShared', listener: () => void): { remove(): void };
}

/** The native share inbox, or null where there is none (web, tests, a build without the module). */
export const nativeShareIn: Native | null = requireOptionalNativeModule<Native>('RecpyShareIn');
