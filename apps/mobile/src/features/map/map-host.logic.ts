// The app's side of the map page (spec: real map design): the view it draws and the messages that carry the pack's
// files to it. Plain functions, so they are tested without a WebView.
import type { Mode } from '@todago/config'
import { chunkMessages, MAP_FILES, type HostMsg, type LngLat, type MapLine, type MapMarker, type MapViewState } from '@todago/map-page/protocol'

export function viewState(p: { centre: LngLat; lines?: MapLine[]; markers?: MapMarker[] }, mode: Mode, tilt: boolean): MapViewState {
  return { mode, tilt, centre: p.centre, lines: p.lines ?? [], markers: p.markers ?? [] }
}

/** Every file the page needs, base64 in chunks for the WebView bridge. */
export function fileMessages(files: Record<string, string>): HostMsg[] {
  return MAP_FILES.flatMap((name) => {
    const b64 = files[name]
    if (b64 === undefined) throw new Error(`map file missing: ${name}`)
    return chunkMessages(name, b64)
  })
}

/** A message as a line of JavaScript for WebView.injectJavaScript (which must end in `true;`). */
export const injectCall = (msg: HostMsg) => `window.__todago&&window.__todago.receive(${JSON.stringify(msg)});true;`
