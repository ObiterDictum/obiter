import '@obiter/test-dom'
import { afterEach, describe, expect, it } from 'bun:test'
import { createOfficeWordAdapter } from './word-adapter'

interface MockChange {
  id: string
  author: string
  date: string
  type: 'Added' | 'Deleted'
  text: string
  state: 'pending' | 'accepted' | 'rejected'
}

function installMockWordHost(initialText: string) {
  let bodyText = initialText
  let selectionText = initialText
  let trackingMode = 'Off'
  let lastSelectedText: string | null = null
  const insertedOoxml: string[] = []
  const comments: string[] = []
  const changes: MockChange[] = []

  const mockWord = {
    async run<T>(callback: (context: unknown) => Promise<T>): Promise<T> {
      const context = {
        document: {
          get changeTrackingMode() {
            return trackingMode
          },
          set changeTrackingMode(mode: string) {
            trackingMode = mode
          },
          body: {
            get text() {
              return bodyText
            },
            load() {},
            search(searchText: string) {
              const found = bodyText.includes(searchText)
              return {
                load() {},
                items: found
                  ? [
                      {
                        text: searchText,
                        load() {},
                        select() {
                          lastSelectedText = searchText
                        },
                        insertOoxml(ooxml: string) {
                          insertedOoxml.push(ooxml)
                          return {
                            text: ooxml,
                            load() {},
                            insertText() {
                              return this
                            },
                            insertComment(comment: string) {
                              comments.push(comment)
                            },
                          }
                        },
                        insertText(replacement: string) {
                          bodyText = bodyText.replace(searchText, replacement)
                          changes.push({
                            id: `tc_${changes.length + 1}`,
                            author: 'Obiter Agent',
                            date: '2026-04-01T12:00:00.000Z',
                            type: 'Added',
                            text: replacement,
                            state: 'pending',
                          })
                          return {
                            text: replacement,
                            load() {},
                            insertText() {
                              return this
                            },
                            insertComment(comment: string) {
                              comments.push(comment)
                            },
                          }
                        },
                      },
                    ]
                  : [],
              }
            },
            getTrackedChanges() {
              const pending = changes.filter((item) => item.state === 'pending')
              return {
                load() {},
                items: pending.map((item) => ({
                  ...item,
                  accept() {
                    item.state = 'accepted'
                  },
                  reject() {
                    item.state = 'rejected'
                  },
                })),
              }
            },
          },
          getSelection() {
            return {
              text: selectionText,
              load() {},
              paragraphs: {
                getFirst() {
                  return { text: selectionText, load() {} }
                },
              },
              insertText(replacement: string) {
                selectionText = replacement
                bodyText = replacement
                return {
                  text: replacement,
                  load() {},
                  insertText() {
                    return this
                  },
                }
              },
            }
          },
        },
        async sync() {},
      }
      return callback(context)
    },
  }

  // SAFETY: test installs an in-memory WordApi 1.6 stub on window.Word.
  ;(window as Window & { Word?: unknown }).Word = mockWord
  return {
    getBodyText: () => bodyText,
    getTrackingMode: () => trackingMode,
    getComments: () => comments,
    getChanges: () => changes,
    getLastSelectedText: () => lastSelectedText,
    getInsertedOoxml: () => insertedOoxml,
  }
}

describe('createOfficeWordAdapter', () => {
  afterEach(() => {
    // SAFETY: clean up mocked Word global between isolated tests.
    delete (window as Window & { Word?: unknown }).Word
  })

  it('reads selection, enables TrackAll, applies tracked change with comment, and accepts/rejects changes', async () => {
    const host = installMockWordHost('Liability shall be unlimited.')
    const adapter = createOfficeWordAdapter()

    expect(adapter.isAvailable()).toBe(true)
    expect((await adapter.readSelection()).text).toBe(
      'Liability shall be unlimited.',
    )

    await adapter.applyTrackedChange({
      searchText: 'unlimited',
      replacementText: 'capped at 12 months fees',
      comment: 'Standard commercial liability cap',
    })

    expect(host.getTrackingMode()).toBe('TrackAll')
    expect(host.getBodyText()).toBe(
      'Liability shall be capped at 12 months fees.',
    )
    expect(host.getComments()).toEqual(['Standard commercial liability cap'])

    const listed = await adapter.listTrackedChanges()
    expect(listed).toHaveLength(1)
    expect(listed[0]?.text).toBe('capped at 12 months fees')

    await adapter.acceptTrackedChange(listed[0]?.id ?? '')
    expect(await adapter.listTrackedChanges()).toHaveLength(0)
  })

  it('fails loudly when the target clause is not found in the document', async () => {
    installMockWordHost('Standard governing law clause.')
    const adapter = createOfficeWordAdapter()

    await expect(
      adapter.applyTrackedChange({
        searchText: 'non-existent indemnity',
        replacementText: 'revised indemnity',
      }),
    ).rejects.toThrow(/Could not locate/i)
  })

  it('selects matching clauses and inserts OOXML when replacementOoxml is provided', async () => {
    const host = installMockWordHost('Clause 4: Indemnity shall be capped.')
    const adapter = createOfficeWordAdapter()

    expect(await adapter.selectText('Indemnity')).toBe(true)
    expect(host.getLastSelectedText()).toBe('Indemnity')
    expect(await adapter.selectText('Missing clause')).toBe(false)

    await adapter.applyTrackedChange({
      searchText: 'Indemnity',
      replacementText: 'Indemnity (revised)',
      replacementOoxml:
        '<pkg:package><w:r><w:t>Indemnity (revised)</w:t></w:r></pkg:package>',
    })
    expect(host.getInsertedOoxml()).toHaveLength(1)
  })
})
