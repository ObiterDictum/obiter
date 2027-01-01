import '@obiter/test-dom'
import { beforeEach, describe, expect, it } from 'bun:test'
import { readPendingCitation, requestCitation } from './pending-citation'

beforeEach(() => {
  window.sessionStorage.clear()
})

describe('pending citation handoff', () => {
  it('is readable only by the document it was left for', () => {
    requestCitation('doc_1', 'Wood v Capita [2017] UKSC 24')
    expect(readPendingCitation('doc_1')?.text).toBe(
      'Wood v Capita [2017] UKSC 24',
    )
    expect(readPendingCitation('doc_2')).toBeNull()
  })
})
