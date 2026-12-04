import '@obiter/test-dom'
import { afterEach, expect, it, mock } from 'bun:test'
import type { ReactNode } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { caseLawEvidence } from '@obiter/contracts/agent-session-test-fixtures'
import type { AgentSessionEvidence } from '@obiter/contracts'

mock.module('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}))

const { EvidencePanel } = await import('./agent-evidence-panel')

afterEach(cleanup)

function renderEvidence(evidence: AgentSessionEvidence) {
  render(<EvidencePanel id="evidence" matterId={null} evidence={evidence} />)
}

it('names the court and formats the decision date for a stored court code', () => {
  renderEvidence({
    ...caseLawEvidence,
    court: 'ewhc-kb',
  } as AgentSessionEvidence)

  expect(screen.getByText("King's Bench Division")).toBeTruthy()
  expect(screen.getByText('14 Feb 2025')).toBeTruthy()
  expect(screen.queryByText('ewhc-kb')).toBeNull()
})

it('keeps a court name that is already readable', () => {
  renderEvidence(caseLawEvidence as AgentSessionEvidence)

  expect(screen.getByText('EWCA Civ')).toBeTruthy()
})
