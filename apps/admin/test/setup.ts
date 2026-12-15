// Unmount rendered trees and clear storage between tests (vitest runs without globals, so RTL can't do it itself).
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  localStorage.clear()
})
