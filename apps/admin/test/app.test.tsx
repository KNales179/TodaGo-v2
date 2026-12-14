import { ARROW_PIN } from '@todago/config'
import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { App } from '../src/App.tsx'

test('shows the admin title and the Arrow Pin logo', () => {
  const { container } = render(<App />)
  expect(screen.getByRole('heading', { name: 'TODA-GO Admin' })).toBeTruthy()
  const svg = container.querySelector('svg[aria-label="TODA-GO"]')
  expect(svg).not.toBeNull()
  const paths = [...svg!.querySelectorAll('path')].map((p) => p.getAttribute('d'))
  expect(paths).toContain(ARROW_PIN.left)
})
