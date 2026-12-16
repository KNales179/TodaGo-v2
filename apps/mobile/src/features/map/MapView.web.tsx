// The one map in the browser: the same map page from the town pack, in an iframe, fed whole files by postMessage.
import type { HostMsg, PageMsg } from '@todago/map-page/protocol'
import { createElement, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { Txt } from '../../components/ui/index.ts'
import { useColors, useT } from '../../lib/theme.ts'
import { loadMapAssets, type MapAssets } from './map-assets.web.ts'
import { TiltButton } from './TiltButton.tsx'
import { useMapView, type MapViewProps } from './use-map-view.ts'

export type { MapLine, MapMarker, MapViewProps } from './use-map-view.ts'

export function MapView(props: MapViewProps) {
  const t = useT()
  const c = useColors()
  const { view, tilt } = useMapView(props)
  const frame = useRef<HTMLIFrameElement | null>(null)
  const ready = useRef(false)
  const latest = useRef({ view, onPress: props.onPress })
  latest.current = { view, onPress: props.onPress }
  const [assets, setAssets] = useState<MapAssets | null>(null)
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading')

  const send = (msg: HostMsg) => frame.current?.contentWindow?.postMessage(msg, '*')

  useEffect(() => {
    loadMapAssets().then(setAssets, () => setState('failed'))
  }, [])
  useEffect(() => {
    if (ready.current) send({ t: 'view', view })
  }, [view])
  useEffect(() => {
    if (!assets) return
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return
      const msg = e.data as PageMsg
      if (msg.t === 'ready') {
        ready.current = true
        for (const [name, bytes] of Object.entries(assets.bytes)) send({ t: 'bytes', name, bytes: bytes.slice(0) })
        send({ t: 'view', view: latest.current.view })
      } else if (msg.t === 'loaded') setState('loaded')
      else if (msg.t === 'press') latest.current.onPress?.(msg.point)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [assets])

  return (
    <View className="flex-1 bg-surface" accessibilityLabel={props.accessibilityLabel} accessible={!!props.accessibilityLabel}>
      {assets
        ? createElement('iframe', {
            ref: frame,
            srcDoc: assets.html,
            title: props.accessibilityLabel ?? 'map',
            style: { border: 0, width: '100%', height: '100%', flex: 1, background: c.surface },
          })
        : null}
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
