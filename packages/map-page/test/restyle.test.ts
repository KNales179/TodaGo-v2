import { describe, expect, it } from 'vitest'
import { restyle, type Restylable } from '../src/restyle.ts'

/** Like MapLibre 6.22: setStyle with a style object diffs it and fires style.load before setStyle returns. */
function diffingMap() {
  const waiting: (() => void)[] = []
  const m: Restylable<string> & { style: string } = {
    style: 'light',
    once: (_t, fn) => waiting.push(fn),
    setStyle(s) {
      this.style = s
      waiting.splice(0).forEach((fn) => fn())
    },
  }
  return m
}

/** A full reload: style.load comes later. */
function reloadingMap() {
  const waiting: (() => void)[] = []
  return {
    once: (_t: 'style.load', fn: () => void) => waiting.push(fn),
    setStyle: () => undefined,
    load: () => waiting.splice(0).forEach((fn) => fn()),
  }
}

describe('restyle', () => {
  it('redraws the route after a theme flip even when the style loads inside setStyle', () => {
    const m = diffingMap()
    let redrawn = 0
    restyle(m, 'dark', () => redrawn++)
    expect(m.style).toBe('dark')
    expect(redrawn).toBe(1)
  })

  it('waits for a style that loads later', () => {
    const m = reloadingMap()
    let redrawn = 0
    restyle(m, 'dark', () => redrawn++)
    expect(redrawn).toBe(0)
    m.load()
    expect(redrawn).toBe(1)
  })
})
