import '@obiter/test-dom'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'bun:test'
import type { AgentPresence as AgentPresenceState } from '@obiter/contracts'
import { AgentPresence } from '../agent-presence'

afterEach(() => {
  cleanup()
})

const states: Array<[AgentPresenceState, string]> = [
  ['idle', 'Heilbron, idle'],
  ['thinking', 'Heilbron, thinking'],
  ['working', 'Heilbron, working'],
  ['needs_approval', 'Heilbron, needs approval'],
  ['done', 'Heilbron, done'],
  ['stuck', 'Heilbron, stuck'],
]

const css = readFileSync(resolve(__dirname, '../agent-presence.css'), 'utf8')

function classOf(name: string) {
  return screen.getByRole('img', { name }).getAttribute('class') ?? ''
}

describe('AgentPresence', () => {
  for (const [state, name] of states)
    it(`names the ${state} indicator as Heilbron and its state`, () => {
      render(<AgentPresence state={state} />)
      const indicator = screen.getByRole('img', { name })
      expect(indicator.getAttribute('data-state')).toBe(state)
      expect(indicator.getAttribute('class')).toContain(
        `agent-presence--${state}`,
      )
    })

  it('marks a live turn live and a past turn still', () => {
    const { rerender } = render(<AgentPresence state="thinking" />)
    expect(classOf('Heilbron, thinking')).toContain('agent-presence--live')
    rerender(<AgentPresence state="thinking" live={false} />)
    expect(classOf('Heilbron, thinking')).toContain('agent-presence--still')
    expect(classOf('Heilbron, thinking')).not.toContain('agent-presence--live')
  })

  it('pulses only live thinking and working states, inside the reduced-motion gate', () => {
    const media = css.indexOf('@media (prefers-reduced-motion: no-preference)')
    const pulse = css.indexOf('animation: agent-presence-pulse')
    expect(media).toBeGreaterThan(-1)
    expect(pulse).toBeGreaterThan(media)
    const compact = css.replace(/\s+/g, '')
    expect(compact).toContain(
      '.agent-presence--live:is(.agent-presence--thinking,.agent-presence--working)',
    )
  })

  it('uses the requested size and honours a label override', () => {
    render(<AgentPresence state="done" size={14} label="Heilbron finished" />)
    const indicator = screen.getByRole('img', { name: 'Heilbron finished' })
    expect(indicator.style.width).toBe('14px')
    expect(indicator.style.height).toBe('14px')
  })
})
