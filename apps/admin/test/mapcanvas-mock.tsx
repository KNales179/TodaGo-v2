// Stands in for MapCanvas in page tests (jsdom has no WebGL): lists overlay features as buttons and offers a
// "click the map" button at a fixed point.
import type { MapCanvasProps } from '../src/features/map/MapCanvas.tsx'

export const MAP_CLICK_POINT: [number, number] = [121.62, 13.93]

export function MapCanvas({ overlays, label, onFeatureClick, onMapClick }: MapCanvasProps) {
  return (
    <div role="region" aria-label={label}>
      {overlays.flatMap((o) =>
        o.data.features.map((f, i) => (
          <button key={`${o.id}-${i}`} type="button" onClick={() => onFeatureClick?.(o.id, (f.properties ?? {}) as Record<string, unknown>)}>
            {`${o.id}:${i}`}
          </button>
        )),
      )}
      <button type="button" onClick={() => onMapClick?.(MAP_CLICK_POINT)}>
        map-click
      </button>
    </div>
  )
}
