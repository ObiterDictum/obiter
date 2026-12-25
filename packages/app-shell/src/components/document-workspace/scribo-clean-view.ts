import type { DocumentChangeWire, DocumentModelWire } from '@obiter/contracts'
import type { DraftState } from '../../document-draft-state'

const TRACKED_TABLE =
  /<w:(?:cellDel|cellMerge)\b|<w:trPr\b[^>]*>(?:(?!<\/w:trPr>)[^])*<w:del\b/u

function removes(change: DocumentChangeWire) {
  return (
    change.kind === 'delete' ||
    (change.kind === 'move' && change.direction === 'from')
  )
}

function acceptedRuns(change: DocumentChangeWire) {
  const segments = change.inlinePosition?.segments ?? [
    { text: change.text, deleted: removes(change) },
  ]
  return segments.flatMap(({ text, deleted }, index) =>
    deleted || !text
      ? []
      : [
          {
            id: `${change.id}:clean:${String(index)}`,
            text,
            preservedXmlFragments: [],
          },
        ],
  )
}

export function cleanView(model: DocumentModelWire, state: DraftState) {
  const stillShown: DocumentChangeWire[] = []
  const removed = new Set(state.deletedParagraphIds)
  const stories = model.stories.map((story) => {
    const changes = model.changes.filter(
      (change) => change.storyPartName === story.partName,
    )
    const paragraphs = story.paragraphs.map((paragraph) => {
      const own = changes.filter(
        (change) => change.paragraphId === paragraph.id,
      )
      if (own.length === 0) return paragraph
      const known = new Set(paragraph.runs.map((run) => run.id))
      const inline = own.filter(
        (change) => change.inlinePosition && change.kind !== 'property',
      )
      const before = (runId: string | null) =>
        inline
          .filter(({ inlinePosition }) => {
            const anchor = inlinePosition?.beforeRunId ?? null
            return (anchor && known.has(anchor) ? anchor : null) === runId
          })
          .flatMap(acceptedRuns)
      const runs = [
        ...paragraph.runs.flatMap((run) => [...before(run.id), run]),
        ...before(null),
      ]
      const mark = own.find(
        (change) => !change.inlinePosition && removes(change),
      )
      const remaining = story.paragraphs.some(
        ({ id }) => id !== paragraph.id && !removed.has(id),
      )
      if (mark && runs.length === 0 && remaining) removed.add(paragraph.id)
      else if (mark && runs.length > 0) stillShown.push(mark)
      return { ...paragraph, runs }
    })
    return { ...story, paragraphs }
  })
  return {
    model: { ...model, stories, changes: stillShown, comments: [] },
    state: { ...state, deletedParagraphIds: [...removed] },
    incomplete:
      stillShown.length > 0 ||
      model.stories.some((story) =>
        TRACKED_TABLE.test(story.preservedXmlFragments.join('')),
      ),
  }
}
