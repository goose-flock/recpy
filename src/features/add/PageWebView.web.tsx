// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { Body } from '@goose/ui-native'
import type { PageWebViewProps } from './PageWebView'

/** Web: no WebView. Link import is Android-only; paste the recipe text instead. */
export function PageWebView(_props: PageWebViewProps) {
  return <Body>Link import works in the Android app. Paste the recipe text here.</Body>
}
