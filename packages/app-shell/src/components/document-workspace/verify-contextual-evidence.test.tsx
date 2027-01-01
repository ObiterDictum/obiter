import '@obiter/test-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { finding, mount } from './verify-contextual-harness'

describe('contextual verification evidence', () => {
  it('opens contextual evidence from a mapped citation', async () => {
    mount([finding()])
    const marker = await screen.findByRole('button', {
      name: /Citation, Citation matches checked source/,
    })
    expect(marker.tagName).toBe('BUTTON')
    fireEvent.click(marker)
    const panel = await screen.findByRole('dialog')
    expect(panel.textContent).toContain('[2012] UKSC 7')
    expect(panel.textContent).toContain('Citation matches checked source')
    expect(panel.textContent).toContain('Checked the stored version.')
  })

  it('never attaches a finding to text that no longer matches what was checked', async () => {
    mount([finding({ excerpt: '[2012] UKSC 9' })])
    await screen.findByRole('region', { name: 'Verification' })
    await waitFor(() => {
      expect(
        screen.queryByRole('button', {
          name: /Citation, Citation matches checked source/,
        }),
      ).toBeNull()
    })
    fireEvent.click(screen.getAllByRole('button', { name: 'All findings' })[0]!)
    const index = await screen.findByRole('dialog')
    expect(index.textContent).toContain('Not shown in the document')
  })

  it('shows one marker per place, with the most serious outcome there', async () => {
    mount([
      finding(),
      finding({
        id: 'vf_1-existence',
        type: 'authority_existence',
        state: 'flagged',
        explanation: 'The stored sources do not hold this authority.',
      }),
    ])
    const markers = await screen.findAllByRole('button', {
      name: /^(Citation|Authority), /,
    })
    expect(markers).toHaveLength(1)
    expect(markers[0]!.getAttribute('aria-label')).toContain('Flagged')
    expect(markers[0]!.getAttribute('aria-label')).toContain('2 findings here')
    fireEvent.click(markers[0]!)
    const panel = await screen.findByRole('dialog')
    expect(panel.textContent).toContain('Flagged')
    expect(panel.textContent).toContain('Authority')
    expect(panel.textContent).not.toContain('Citation matches checked source')
  })
})
