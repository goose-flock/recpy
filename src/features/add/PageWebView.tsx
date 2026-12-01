// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

/**
 * "Open the page": a full-screen WebView so consent walls, bot checks and pages that build their recipe in JavaScript
 * work as in a browser. The slab `IMPORT / This page` asks the page for its HTML and hands it to
 * `onHtml` with the address the browser ended on. react-native-webview is imported only here; PageWebView.web.tsx
 * says the feature is Android-only.
 */
import { useRef, useState, type ComponentType, type Ref } from 'react'
import { View } from 'react-native'
import { WebView as RNWebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview'
import { Slab } from '@goose/ui-native'
import { USER_AGENT } from './fetchPage'

export interface PageWebViewProps {
  url: string
  /** Called with the page's full HTML and the URL it ended on, when the user taps IMPORT. */
  onHtml(html: string, finalUrl: string): void
}

/** The package types WebView as a plain function component, but at run time it takes a ref with `injectJavaScript`. */
type Handle = { injectJavaScript(script: string): void }
const WebView = RNWebView as unknown as ComponentType<WebViewProps & { ref?: Ref<Handle> }>

const GRAB = 'window.ReactNativeWebView.postMessage(document.documentElement.outerHTML); true;'

export function PageWebView({ url, onHtml }: PageWebViewProps) {
  const ref = useRef<Handle>(null)
  const [current, setCurrent] = useState(url)
  const [reading, setReading] = useState(false)

  const onMessage = (e: WebViewMessageEvent) => {
    // The page can post messages too; only the reply to the Import tap counts.
    if (!reading) return
    setReading(false)
    onHtml(e.nativeEvent.data, current)
  }

  return (
    <View style={{ flex: 1 }}>
      <WebView
        ref={ref}
        source={{ uri: url }}
        style={{ flex: 1 }}
        userAgent={USER_AGENT}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        onNavigationStateChange={(s) => setCurrent(s.url)}
        onMessage={onMessage}
        originWhitelist={['https://*', 'http://*']}
      />
      <Slab
        inset
        label={reading ? 'Reading' : 'Import'}
        figure={{ value: 'This page' }}
        steps={[44, 28]}
        onPress={() => {
          setReading(true)
          ref.current?.injectJavaScript(GRAB)
        }}
      />
    </View>
  )
}
