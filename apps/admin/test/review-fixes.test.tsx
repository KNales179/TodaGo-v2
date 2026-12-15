// Stage 5 final review fixes.
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useWake } from '../src/App.tsx'
import { Dialog } from '../src/components/ui.tsx'
import { fakeApi, renderSite } from './render.tsx'

vi.mock('../src/features/map/MapCanvas.tsx', () => import('./mapcanvas-mock.tsx'))

afterEach(() => vi.useRealTimers())

describe('review fix: no endless re-rendering, dialogs keep focus', () => {
  it('the wake-up timer stops once the site has opened', async () => {
    vi.useFakeTimers()
    let renders = 0
    const health = async () => ({ ok: true })
    const { result } = renderHook(() => {
      renders += 1
      return useWake(health)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500)
    })
    expect(result.current.step).toBe('done')
    const after = renders
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(renders).toBe(after)
  })

  it('a dialog re-rendered with a new onClose leaves focus where the user put it', async () => {
    function Host() {
      const [n, setN] = useState(0)
      return (
        <Dialog title="Form" onClose={() => undefined}>
          <input aria-label="first" />
          <input aria-label="second" onChange={() => setN(n + 1)} />
        </Dialog>
      )
    }
    render(<Host />)
    const second = screen.getByLabelText('second')
    await userEvent.click(second)
    await userEvent.type(second, 'abc')
    expect(document.activeElement).toBe(second)
  })
})

describe('review fix: New TODA starts empty', () => {
  it('after editing a TODA, New TODA has an empty form', async () => {
    const toda = { id: 't1', name: 'Market TODA', terminal: [121.61, 13.93] as [number, number], zoneRadiusM: 0, barangay: 'Poblacion', active: true, lines: [] }
    renderSite({ api: fakeApi({ todas: async () => ({ items: [toda] }), toda: async () => ({ toda }) }), path: '/todas' })
    await userEvent.click(await screen.findByRole('button', { name: 'Market TODA' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Edit TODA' }))
    await waitFor(() => expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Market TODA'))
    await userEvent.click(screen.getByRole('button', { name: 'New TODA' }))
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Barangay') as HTMLInputElement).value).toBe('')
  })
})
