import { describe, expect, it } from 'bun:test'
import { tabSaveState } from './document-save-state'

const base = {
  versionLabel: 'version 2',
  offline: false,
  remoteChange: false,
}

describe('tabSaveState', () => {
  it('says the changes are not saved while the browser is offline', () => {
    const state = tabSaveState({
      ...base,
      offline: true,
      status: 'unsaved',
    })
    expect(state.label).toBe('Offline · changes not saved')
    expect(state.detail).toContain('version 2')
  })

  it('reports a newer version on the server rather than implying a clean save', () => {
    expect(
      tabSaveState({ ...base, remoteChange: true, status: 'unsaved' }).label,
    ).toBe('Newer version on the server')
  })
})
