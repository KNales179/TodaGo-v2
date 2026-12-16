// The one map (spec: real map design): Sakto's MapLibre map page from the town pack, in a WebView, fed the pack's
// map file and fonts through the bridge. Works in Expo Go; the browser build uses MapView.web.tsx.
import type { PageMsg } from '@todago/map-page/protocol'
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { WebView as RNWebView, type WebViewMessageEvent } from 'react-native-webview'
import { Txt } from '../../components/ui/index.ts'
import { useColors, useT } from '../../lib/theme.ts'
import { loadMapAssets, type MapAssets } from './map-assets'
import { fileMessages, injectCall } from './map-host.logic.ts'
import { TiltButton } from './TiltButton.tsx'
import { useMapView, type MapViewProps } from './use-map-view.ts'

export type { MapLine, MapMarker, MapViewProps } from './use-map-view.ts'

// react-native-webview 14 types its props as `WebViewProps & P` with P defaulting to undefined, which TypeScript
// reduces to never; pinning P to object restores them.
const WebView = RNWebView<object>
type WebView = RNWebView<object>

export function MapView(props: MapViewProps) {
  const t = useT()
  const c = useColors()
  const { view, tilt } = useMapView(props)
  const web = useRef<WebView>(null)
  const ready = useRef(false)
  const latest = useRef({ view, onPress: props.onPress })
  latest.current = { view, onPress: props.onPress }
  const [assets, setAssets] = useState<MapAssets | null>(null)
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading')

  useEffect(() => {
    loadMapAssets().then(setAssets, () => setState('failed'))
  }, [])
  useEffect(() => {
    if (ready.current) web.current?.injectJavaScript(injectCall({ t: 'view', view }))
  }, [view])

  const onMessage = (e: WebViewMessageEvent) => {
    let msg: PageMsg
    try {
      msg = JSON.parse(e.nativeEvent.data) as PageMsg
    } catch {
      return
    }
    if (msg.t === 'ready' && assets) {
      ready.current = true
      try {
        for (const m of fileMessages(assets.files)) web.current?.injectJavaScript(injectCall(m))
        web.current?.injectJavaScript(injectCall({ t: 'view', view: latest.current.view }))
      } catch {
        setState('failed')
      }
    } else if (msg.t === 'loaded') setState('loaded')
    else if (msg.t === 'press') latest.current.onPress?.(msg.point)
  }

  return (
    <View className="flex-1 bg-surface" accessibilityLabel={props.accessibilityLabel} accessible={!!props.accessibilityLabel}>
      {assets ? (
        <WebView
          ref={web}
          originWhitelist={['*']}
          source={{ html: assets.html, baseUrl: 'https://map.todago.local/' }}
          onMessage={onMessage}
          style={{ flex: 1, backgroundColor: c.surface }}
          containerStyle={{ backgroundColor: c.surface }}
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          setSupportMultipleWindows={false}
          javaScriptEnabled
        />
      ) : null}
      {state !== 'loaded' ? (
        <View className="absolute inset-0 items-center justify-center gap-3 bg-surface" pointerEvents="none">
          {state === 'loading' ? <ActivityIndicator color={c.primary} /> : null}
          <Txt tone="muted">{t(state === 'failed' ? 'map.failed' : 'map.loading')}</Txt>
        </View>
      ) : (
        <TiltButton tilt={tilt} />
      )}
    </View>
  )
}
