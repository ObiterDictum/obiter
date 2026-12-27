import { describe, expect, it } from 'bun:test'
import type { DocumentModelWire } from '@obiter/contracts'
import { documentServer } from './components/document-workspace/docx-workspace-save-server'
import {
  lineageCoversCoveredSlots,
  rebaseLiveDraftState,
  translateSnapshot,
  type SaveBaseline,
} from './document-history-baseline'
import { storyFlowParagraphIds } from './document-edits'
import {
  emptyDraftState,
  planDocumentSave,
  type DraftState,
} from './document-save-plan'
import { applyWordEdit, blockText, type WordEdit } from './document-word-edits'

type Snapshot = { state: DraftState; text: string[] }

const flow = (model: DocumentModelWire, state: DraftState) =>
  storyFlowParagraphIds(
    model.stories[0],
    state.inserts,
    state.deletedParagraphIds,
  )

function random(seed: number) {
  let state = seed
  return (below: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return Math.floor((state / 2 ** 32) * below)
  }
}

async function journey(seed: number, bold: boolean) {
  const pick = random(seed)
  const server = await documentServer(['Hello', 'tail', 'end', 'z'])
  if (bold)
    await server.apply(
      ['para-000001', 'para-000002'].map((paragraphId) => ({
        type: 'set_run_emphasis',
        paragraphId,
        from: 1,
        to: 3,
        bold: true,
      })),
    )
  let { model } = server.modelFor()
  let now: Snapshot = {
    state: emptyDraftState(),
    text: ['Hello', 'tail', 'end', 'z'],
  }
  let past: Snapshot[] = []
  let sent: SaveBaseline | undefined
  const steps: string[] = []

  const expectWordsKept = (step: string) => {
    steps.push(step)
    const shown = flow(model, now.state).map((id) =>
      blockText(model, now.state, id),
    )
    expect({ seed, steps, shown }).toEqual({ seed, steps, shown: now.text })
  }
  const edit = (change: WordEdit, at: number, ...lines: string[]) => {
    const next = `new-${String(steps.length)}`
    const result = applyWordEdit(model, now.state, change, next)
    if (!result) throw new Error(`refused to ${change.type}`)
    past.push(now)
    const text = [...now.text]
    text.splice(at, change.type === 'deleteBackward' ? 2 : 1, ...lines)
    now = { state: { ...now.state, ...result.state }, text }
    expectWordsKept(`${change.type} in ${String(at)}`)
  }

  while (steps.length < 25) {
    const ids = flow(model, now.state)
    const at = pick(ids.length)
    const paragraphId = ids[at] ?? ''
    const line = now.text[at] ?? ''
    const offset = pick(line.length + 1)
    const [left, right] = [line.slice(0, offset), line.slice(offset)]
    const action = pick(12)
    if (action < 3) {
      const insert = `<${String(steps.length)}>`
      const change = { type: 'replace', paragraphId, offset, insert } as const
      edit(change, at, left + insert + right)
    } else if (action < 6) {
      const above = now.text[at - 1]
      if (above === undefined) continue
      edit(
        { type: 'deleteBackward', paragraphId, offset: 0 },
        at - 1,
        above + line,
      )
    } else if (action === 6) {
      edit({ type: 'split', paragraphId, offset }, at, left, right)
    } else if (action < 9) {
      now = past.pop() ?? now
      expectWordsKept('undo')
    } else if (sent) {
      const baseline = { ...sent, toModel: server.modelFor().model }
      const { state, unresolved } = rebaseLiveDraftState(now.state, baseline)
      expect(unresolved).toBe(false)
      past = past.map((item) => {
        const translated = translateSnapshot(item.state, baseline)
        if (!translated) throw new Error('an undo step was lost')
        return { ...item, state: translated }
      })
      sent = undefined
      model = baseline.toModel
      now = { ...now, state }
      expectWordsKept('arrive')
    } else {
      const { operations, covered } = planDocumentSave(model, now.state)
      if (operations.length === 0) continue
      const { lineage, versionId } = await server.apply(operations)
      sent = { covered, sent: now.state, fromModel: model, lineage, versionId }
      expect(lineageCoversCoveredSlots(lineage, sent)).toBe(true)
      steps.push('save')
    }
  }
}

describe('drafts carried across saves', () => {
  it.each([false, true])(
    'keeps every word once and in place however typing, joins, splits, undos and saves fall, bold words %p',
    async (bold) => {
      for (let seed = 1; seed <= 60; seed += 1) await journey(seed, bold)
    },
  )
})
