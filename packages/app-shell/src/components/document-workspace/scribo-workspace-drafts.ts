import type { DocumentModelWire } from '@obiter/contracts'
import {
  collectEditOperations,
  editableStories,
  type EditorState,
} from '@scribo/core'

export type Drafts = Record<string, string>
export const DRAFT_HISTORY_LIMIT = 50

export function buildBaselineTexts(model: DocumentModelWire) {
  const texts = new Map<string, string>()
  for (const story of editableStories(model))
    for (const paragraph of story.paragraphs)
      for (const run of paragraph.runs) texts.set(run.id, run.text)
  return texts
}

export function pendingFromShadow(
  model: DocumentModelWire,
  state: EditorState,
  baseline: ReadonlyMap<string, string>,
) {
  const pending: Drafts = {}
  for (const story of editableStories(model))
    for (const paragraph of story.paragraphs)
      for (const run of paragraph.runs) {
        const original = baseline.get(run.id)
        if (original === undefined) continue
        const text = state.drafts[run.id] ?? run.text
        if (text !== original) pending[run.id] = text
      }
  return pending
}

export function sameDrafts(a: Drafts, b: Drafts) {
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => a[key] === b[key])
  )
}

export function applyRunDrafts(model: DocumentModelWire, drafts: Drafts) {
  let changed = false
  const stories = model.stories.map((story) => {
    let storyChanged = false
    const paragraphs = story.paragraphs.map((paragraph) => {
      let paragraphChanged = false
      const runs = paragraph.runs.map((run) => {
        const text = drafts[run.id]
        if (text === undefined || text === run.text) return run
        paragraphChanged = true
        return { ...run, text }
      })
      if (!paragraphChanged) return paragraph
      storyChanged = true
      return { ...paragraph, runs }
    })
    if (!storyChanged) return story
    changed = true
    return { ...story, paragraphs }
  })
  return changed ? { ...model, stories } : model
}

export function replaceRunOperations(model: DocumentModelWire, drafts: Drafts) {
  return collectEditOperations(model, drafts, [], [], {}).filter(
    (operation) => operation.type === 'replace_run_text',
  )
}
