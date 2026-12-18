export interface WordTrackedChangeItem {
  id: string
  author: string
  date: string
  type: 'Added' | 'Deleted' | 'Other'
  text: string
}

export interface WordCommentItem {
  id: string
  author: string
  content: string
  resolved: boolean
}

export interface WordSelectionSnapshot {
  text: string
  paragraphText: string
}

export interface ApplyTrackedChangeInput {
  searchText?: string
  replacementText: string
  replacementOoxml?: string
  comment?: string
}

export interface WordHostAdapter {
  isAvailable(): boolean
  readSelection(): Promise<WordSelectionSnapshot>
  readDocumentText(): Promise<string>
  selectText(searchText: string): Promise<boolean>
  applyTrackedChange(input: ApplyTrackedChangeInput): Promise<void>
  listTrackedChanges(): Promise<WordTrackedChangeItem[]>
  acceptTrackedChange(changeId: string): Promise<void>
  rejectTrackedChange(changeId: string): Promise<void>
  listComments(): Promise<WordCommentItem[]>
  replyToComment(commentId: string, replyText: string): Promise<void>
}

interface OfficeWordRange {
  text: string
  load(props: string): void
  select?(): void
  insertText(
    text: string,
    location: 'Replace' | 'After' | 'Before',
  ): OfficeWordRange
  insertOoxml?(
    ooxml: string,
    location: 'Replace' | 'After' | 'Before',
  ): OfficeWordRange
  insertComment?(commentText: string): void
  paragraphs?: {
    getFirst(): {
      text: string
      load(props: string): void
    }
  }
}

interface OfficeWordTrackedChange {
  id?: string
  author: string
  date: string | Date
  type: string
  text: string
  accept(): void
  reject(): void
}

interface OfficeWordComment {
  id: string
  authorName?: string
  content?: string
  resolved?: boolean
  reply?(replyText: string): void
}

interface OfficeWordContext {
  document: {
    changeTrackingMode: string
    body: {
      text: string
      load(props: string): void
      search(
        searchText: string,
        options?: { matchCase?: boolean },
      ): {
        items: OfficeWordRange[]
        load(props: string): void
      }
      getTrackedChanges(): {
        items: OfficeWordTrackedChange[]
        load(props: string): void
      }
      getComments?(): {
        items: OfficeWordComment[]
        load(props: string): void
      }
    }
    getSelection(): OfficeWordRange
  }
  sync(): Promise<void>
}

interface OfficeWordGlobal {
  run<T>(callback: (context: OfficeWordContext) => Promise<T>): Promise<T>
}

interface WindowWithWord extends Window {
  Word?: OfficeWordGlobal
}

function getWordGlobal(): OfficeWordGlobal | undefined {
  if (typeof window === 'undefined') return undefined
  // SAFETY: window.Word is injected at runtime by Microsoft Office.js (WordApi 1.6) or the mocked E2E host.
  return (window as WindowWithWord).Word
}

function normaliseChangeType(raw: string): WordTrackedChangeItem['type'] {
  if (raw === 'Added' || raw === 'Deleted') return raw
  return 'Other'
}

function changeStableId(
  change: OfficeWordTrackedChange,
  index: number,
): string {
  if (typeof change.id === 'string' && change.id.trim().length > 0) {
    return change.id
  }
  return `tc_${index}_${change.type}_${change.text.slice(0, 24)}`
}

export function createOfficeWordAdapter(): WordHostAdapter {
  const requireWord = (): OfficeWordGlobal => {
    const word = getWordGlobal()
    if (!word) {
      throw new Error(
        'Microsoft Word host (WordApi 1.6) is not available in this browser context.',
      )
    }
    return word
  }

  return {
    isAvailable: () => getWordGlobal() !== undefined,

    readSelection: async () =>
      requireWord().run(async (context) => {
        const selection = context.document.getSelection()
        selection.load('text')
        const paragraph = selection.paragraphs?.getFirst()
        paragraph?.load('text')
        await context.sync()
        return {
          text: selection.text ?? '',
          paragraphText: paragraph?.text ?? selection.text ?? '',
        }
      }),

    readDocumentText: async () =>
      requireWord().run(async (context) => {
        const body = context.document.body
        body.load('text')
        await context.sync()
        return body.text ?? ''
      }),

    selectText: async (searchText) =>
      requireWord().run(async (context) => {
        const trimmed = searchText.trim()
        if (!trimmed) return false
        const results = context.document.body.search(trimmed, {
          matchCase: false,
        })
        results.load('items/text')
        await context.sync()
        const first = results.items[0]
        if (!first) return false
        first.select?.()
        await context.sync()
        return true
      }),

    applyTrackedChange: async (input) =>
      requireWord().run(async (context) => {
        context.document.changeTrackingMode = 'TrackAll'
        let target: OfficeWordRange
        if (input.searchText && input.searchText.trim().length > 0) {
          const results = context.document.body.search(input.searchText, {
            matchCase: false,
          })
          results.load('items/text')
          await context.sync()
          const first = results.items[0]
          if (!first) {
            throw new Error(
              'Could not locate the target clause in the active Word document.',
            )
          }
          target = first
        } else {
          target = context.document.getSelection()
        }

        const inserted =
          input.replacementOoxml && target.insertOoxml
            ? target.insertOoxml(input.replacementOoxml, 'Replace')
            : target.insertText(input.replacementText, 'Replace')
        if (input.comment && input.comment.trim().length > 0) {
          inserted.insertComment?.(input.comment.trim())
        }
        await context.sync()
      }),

    listTrackedChanges: async () =>
      requireWord().run(async (context) => {
        const changes = context.document.body.getTrackedChanges()
        changes.load('items/id,items/author,items/date,items/type,items/text')
        await context.sync()
        return changes.items.map((item, index) => ({
          id: changeStableId(item, index),
          author: item.author || 'Unknown author',
          date:
            item.date instanceof Date
              ? item.date.toISOString()
              : String(item.date ?? ''),
          type: normaliseChangeType(item.type),
          text: item.text ?? '',
        }))
      }),

    acceptTrackedChange: async (changeId) =>
      requireWord().run(async (context) => {
        const changes = context.document.body.getTrackedChanges()
        changes.load('items/id,items/type,items/text')
        await context.sync()
        const match = changes.items.find(
          (item, index) => changeStableId(item, index) === changeId,
        )
        if (!match) {
          throw new Error(
            'Tracked change is no longer present in the document.',
          )
        }
        match.accept()
        await context.sync()
      }),

    rejectTrackedChange: async (changeId) =>
      requireWord().run(async (context) => {
        const changes = context.document.body.getTrackedChanges()
        changes.load('items/id,items/type,items/text')
        await context.sync()
        const match = changes.items.find(
          (item, index) => changeStableId(item, index) === changeId,
        )
        if (!match) {
          throw new Error(
            'Tracked change is no longer present in the document.',
          )
        }
        match.reject()
        await context.sync()
      }),

    listComments: async () =>
      requireWord().run(async (context) => {
        const collection = context.document.body.getComments?.()
        if (!collection) return []
        collection.load(
          'items/id,items/authorName,items/content,items/resolved',
        )
        await context.sync()
        return collection.items.map((item) => ({
          id: item.id,
          author: item.authorName || 'Unknown author',
          content: item.content ?? '',
          resolved: Boolean(item.resolved),
        }))
      }),

    replyToComment: async (commentId, replyText) =>
      requireWord().run(async (context) => {
        const collection = context.document.body.getComments?.()
        if (!collection) {
          throw new Error('Word comments API is not available in this host.')
        }
        collection.load('items/id')
        await context.sync()
        const match = collection.items.find((item) => item.id === commentId)
        if (!match) {
          throw new Error('Comment is no longer present in the document.')
        }
        match.reply?.(replyText)
        await context.sync()
      }),
  }
}
