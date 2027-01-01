import '@obiter/test-dom'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'bun:test'
import { vi } from '../../../../../scripts/test/vitest-compat'
import type {
  DocumentEditOperation,
  DocumentModelWire,
} from '@obiter/contracts'
import {
  applyDocumentEdits,
  applyTrackedChangeDecisions,
  buildVersionLineage,
  canonicaliseParagraphIdentities,
  createLineageRecorder,
  createSyntheticDocx,
  parseDocx,
  serialiseDocx,
  writeTrackRevisions,
} from '@scribo/ooxml'
import { ApiError } from '../../api'
import { command, mountWorkspace } from './docx-workspace-harness'
import { bodyField, clickParagraph } from './paragraph-selection-harness'
import {
  commandDisabled,
  openRibbonTab,
  setTrackChanges,
} from './editor-test-commands'

const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const PICTURE_WIDTH_PX = 300
const PICTURE_HEIGHT_PX = 200

function stubImagePicker() {
  const image = globalThis.Image
  const { createObjectURL, revokeObjectURL } = URL
  class StubbedImage {
    naturalWidth = PICTURE_WIDTH_PX
    naturalHeight = PICTURE_HEIGHT_PX
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    set src(_value: string) {
      queueMicrotask(() => this.onload?.())
    }
  }
  Object.assign(globalThis, { Image: StubbedImage })
  Object.assign(URL, {
    createObjectURL: () => 'blob:pending-image',
    revokeObjectURL: () => undefined,
  })
  return () => {
    Object.assign(globalThis, { Image: image })
    Object.assign(URL, { createObjectURL, revokeObjectURL })
  }
}

function stubHeldImagePicker() {
  const image = globalThis.Image
  const { createObjectURL, revokeObjectURL } = URL
  const pending: Array<() => void> = []
  class HeldImage {
    naturalWidth = PICTURE_WIDTH_PX
    naturalHeight = PICTURE_HEIGHT_PX
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    set src(_value: string) {
      pending.push(() => this.onload?.())
    }
  }
  Object.assign(globalThis, { Image: HeldImage })
  Object.assign(URL, {
    createObjectURL: () => 'blob:pending-image',
    revokeObjectURL: () => undefined,
  })
  return {
    release() {
      for (const fire of pending.splice(0)) fire()
    },
    restore() {
      Object.assign(globalThis, { Image: image })
      Object.assign(URL, { createObjectURL, revokeObjectURL })
    },
  }
}

function insertPictureFile() {
  fireEvent.click(command('Picture'))
  const input = screen.getByLabelText('Insert picture')
  const bytes = Uint8Array.from(atob(PNG_BASE64), (char) => char.charCodeAt(0))
  const file = new File([bytes], 'figure.png', { type: 'image/png' })
  Object.defineProperty(input, 'files', { configurable: true, value: [file] })
  fireEvent.change(input)
}

type PersistedParagraph = { runs: Array<{ text: string }> }

async function storedPicture(initial: readonly string[]) {
  const document = await parseDocx(await createSyntheticDocx(initial))
  const anchor = document.model.stories.find(
    (story) => story.kind === 'document',
  )?.paragraphs[0]
  if (!anchor) throw new Error('The fixture paragraph is missing.')
  applyDocumentEdits(document, [
    {
      type: 'insert_image',
      paragraphId: anchor.id,
      offset: 0,
      contentType: 'image/png',
      dataBase64: PNG_BASE64,
      widthPx: PICTURE_WIDTH_PX,
      heightPx: PICTURE_HEIGHT_PX,
      name: 'Figure',
    },
  ])
  return serialiseDocx(document)
}

function toPersisted(model: DocumentModelWire): PersistedParagraph[] {
  const story = model.stories.find((item) => item.kind === 'document')
  return (story?.paragraphs ?? []).map((item) => ({
    runs: item.runs.map((run) => ({ text: run.text })),
  }))
}

async function server(initial: readonly string[]) {
  let bytes = await storedPicture(initial)
  let parsed = await parseDocx(bytes)
  let version = 1
  let paragraphs = toPersisted(parsed.model)

  const apply = async (
    operations: readonly DocumentEditOperation[] = [],
    trackChanges?: boolean,
  ) => {
    const baseVersionId = `ver_${String(version)}`
    const document = await parseDocx(bytes)
    const recorder = createLineageRecorder(document.model)
    const tracking = trackChanges ?? document.model.trackRevisions
    if (operations.length > 0) {
      applyDocumentEdits(
        document,
        operations,
        tracking
          ? { author: 'Lex', date: '2026-09-27T12:00:00.000Z' }
          : undefined,
        recorder,
      )
    }
    if (trackChanges !== undefined) writeTrackRevisions(document, trackChanges)
    const canonical = canonicaliseParagraphIdentities(document)
    const nextVersion = version + 1
    const lineage = buildVersionLineage({
      recorder,
      model: document.model,
      canonicalParagraphIds: canonical,
      baseVersionId,
      versionId: `ver_${String(nextVersion)}`,
      runAddressesReliable: !tracking,
    })
    bytes = await serialiseDocx(document)
    version = nextVersion
    parsed = await parseDocx(bytes)
    paragraphs = toPersisted(parsed.model)
    return {
      documentId: 'doc_1',
      versionId: `ver_${String(version)}`,
      versionNumber: version,
      lineage,
    }
  }
  let lastSave: Promise<void> = Promise.resolve()
  const editAsync = vi.fn(
    (input: {
      operations?: DocumentEditOperation[]
      trackChanges?: boolean
    }) => {
      const result = apply(input.operations ?? [], input.trackChanges)
      lastSave = result.then(() => undefined)
      return result
    },
  )
  const decideAsync = vi.fn(
    async (input: {
      baseVersionId: string
      action: 'accept' | 'reject'
      changeIds: string[]
      removeParagraphIds?: string[]
      trackRevisions?: boolean
    }) => {
      if (input.baseVersionId !== `ver_${String(version)}`) {
        throw new ApiError(
          'conflict_detected',
          'The document has changed since review began.',
          409,
          'req_1',
        )
      }
      const document = await parseDocx(bytes)
      applyTrackedChangeDecisions(
        document,
        input.changeIds,
        input.action,
        input.removeParagraphIds,
      )
      if (input.trackRevisions !== undefined) {
        writeTrackRevisions(document, input.trackRevisions)
      }
      const nextVersion = version + 1
      bytes = await serialiseDocx(document)
      version = nextVersion
      parsed = await parseDocx(bytes)
      paragraphs = toPersisted(parsed.model)
      return {
        documentId: 'doc_1',
        versionId: `ver_${String(version)}`,
        versionNumber: version,
        lineage: buildVersionLineage({
          recorder: createLineageRecorder(parsed.model),
          model: parsed.model,
          canonicalParagraphIds: new Map(),
          baseVersionId: input.baseVersionId,
          versionId: `ver_${String(nextVersion)}`,
          runAddressesReliable: true,
        }),
      }
    },
  )
  return {
    editAsync,
    decideAsync,
    apply,
    waitForSave: () => lastSave,
    get paragraphs() {
      return paragraphs
    },
    modelFor: () => ({
      versionId: `ver_${String(version)}`,
      versionNumber: version,
      model: parsed.model,
    }),
  }
}

type Server = Awaited<ReturnType<typeof server>>

function saveButton() {
  return command('Save')
}

function saveState() {
  return document
    .querySelector('[data-save-state]')
    ?.getAttribute('data-save-state')
}

async function clickSaveAndSettle(target: Server, calls: number) {
  fireEvent.click(saveButton())
  await waitFor(() => expect(target.editAsync).toHaveBeenCalledTimes(calls))
  await target.waitForSave()
}

function picture() {
  const node = document.querySelector('[data-picture-run-id]')
  if (!(node instanceof HTMLElement)) throw new Error('The picture is missing.')
  return node
}

function pictureWidth() {
  return Math.round(Number.parseFloat(picture().style.width))
}

function handle(corner: 'nw' | 'ne' | 'sw' | 'se') {
  const node = document.querySelector(`[data-picture-handle="${corner}"]`)
  if (!(node instanceof HTMLElement)) {
    throw new Error(`The ${corner} handle is missing.`)
  }
  return node
}

function drag(
  corner: 'nw' | 'ne' | 'sw' | 'se',
  deltaX: number,
  deltaY: number,
  { shift = false }: { shift?: boolean } = {},
) {
  fireEvent.pointerDown(handle(corner), {
    clientX: 400,
    clientY: 300,
    shiftKey: shift,
  })
  fireEvent.pointerMove(window, {
    clientX: 400 + deltaX,
    clientY: 300 + deltaY,
    shiftKey: shift,
  })
  fireEvent.pointerUp(window, { clientX: 400 + deltaX, clientY: 300 + deltaY })
}

async function selectPicture() {
  fireEvent.click(picture())
  await waitFor(() =>
    expect(picture().getAttribute('data-picture-selected')).toBe('true'),
  )
}

function sizesIn(operations: DocumentEditOperation[]) {
  return operations.filter(
    (
      operation,
    ): operation is Extract<
      DocumentEditOperation,
      { type: 'set_image_size' }
    > => operation.type === 'set_image_size',
  )
}

describe('the picture size control', () => {
  it('refuses to resize under tracked changes and says why', async () => {
    const restorePicker = stubImagePicker()
    try {
      const target = await server(['Page body'])
      mountWorkspace({
        editAsync: target.editAsync,
        decideAsync: target.decideAsync,
        modelFor: target.modelFor,
      })
      await selectPicture()
      setTrackChanges(true)
      await waitFor(() =>
        expect(
          screen.getByText(
            'Picture size changes are not recorded as tracked changes',
          ),
        ).toBeDefined(),
      )
      expect(
        screen.getByLabelText('Picture width in centimetres'),
      ).toHaveProperty('disabled', true)
      drag('se', 40, 0)
      await waitFor(() => expect(pictureWidth()).toBe(PICTURE_WIDTH_PX))
    } finally {
      restorePicker()
    }
  })
})

describe('saving a picture resize', () => {
  it('saves the new size and keeps undo working across the save', async () => {
    const target = await server(['Page body'])
    mountWorkspace({
      editAsync: target.editAsync,
      decideAsync: target.decideAsync,
      modelFor: target.modelFor,
    })
    await selectPicture()
    drag('se', 40, 0)
    await waitFor(() => expect(pictureWidth()).toBe(340))

    await clickSaveAndSettle(target, 1)
    await waitFor(() => expect(saveState()).toBe('saved'))
    const operations = target.editAsync.mock.calls[0]?.[0].operations ?? []
    expect(sizesIn(operations)).toEqual([
      expect.objectContaining({ widthPx: 340, heightPx: 227 }),
    ])

    openRibbonTab('Home')
    fireEvent.click(command('Undo'))
    await waitFor(() => expect(pictureWidth()).toBe(PICTURE_WIDTH_PX))
    expect(saveState()).toBe('unsaved')
  })
})

describe('saving while a picture is still being read', () => {
  it('keeps Save disabled until the image read lands, then saves the picture', async () => {
    const picker = stubHeldImagePicker()
    try {
      const target = await server(['Page body'])
      mountWorkspace({
        editAsync: target.editAsync,
        decideAsync: target.decideAsync,
        modelFor: target.modelFor,
      })
      clickParagraph('para-000001', 0)
      fireEvent.change(bodyField(), {
        target: { value: 'Page body edited' },
      })
      openRibbonTab('Insert')
      insertPictureFile()

      await waitFor(() => expect(commandDisabled(command('Save'))).toBe(true))
      fireEvent.click(command('Save'))
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(target.editAsync).not.toHaveBeenCalled()

      picker.release()
      await waitFor(() =>
        expect(document.querySelectorAll('[data-picture-run-id]')).toHaveLength(
          2,
        ),
      )
      await waitFor(() => expect(commandDisabled(command('Save'))).toBe(false))
      await clickSaveAndSettle(target, 1)
      const operations = target.editAsync.mock.calls[0]?.[0].operations ?? []
      expect(
        operations.some((operation) => operation.type === 'insert_image'),
      ).toBe(true)
    } finally {
      picker.restore()
    }
  })
})
