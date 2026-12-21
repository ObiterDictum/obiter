import '@obiter/test-dom'
import { afterEach, describe, expect, it } from 'bun:test'
import { cleanup, render, screen } from '@testing-library/react'
import { usePreferredEditor } from './preferred-editor'
import { SHELL_STORAGE_KEY } from './shell-preferences'

function Probe() {
  return <p>{usePreferredEditor()}</p>
}

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe('preferred editor preference', () => {
  it('reads the stored scribo editor preference', () => {
    window.localStorage.setItem(SHELL_STORAGE_KEY.preferredEditor, 'scribo')
    render(<Probe />)
    expect(screen.getByText('scribo')).toBeTruthy()
  })

  it('falls back to the built-in editor for an unknown stored value', () => {
    window.localStorage.setItem(SHELL_STORAGE_KEY.preferredEditor, 'unknown')
    render(<Probe />)
    expect(screen.getByText('obiter')).toBeTruthy()
  })
})
