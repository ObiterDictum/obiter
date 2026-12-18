import { useCallback, useEffect, useState } from 'react'
import { Button } from '@obiter/ui'
import type {
  WordHostAdapter,
  WordTrackedChangeItem,
} from '../office/word-adapter'

export function TrackedChangesTab({
  word,
  refreshSignal,
}: {
  word: WordHostAdapter
  refreshSignal: number
}) {
  const [items, setItems] = useState<WordTrackedChangeItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!word.isAvailable()) return
    setLoading(true)
    setError(null)
    try {
      setItems(await word.listTrackedChanges())
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not read tracked changes from Word.',
      )
    } finally {
      setLoading(false)
    }
  }, [word])

  useEffect(() => {
    void reload()
  }, [reload, refreshSignal])

  async function handleAction(changeId: string, action: 'accept' | 'reject') {
    setError(null)
    try {
      if (action === 'accept') {
        await word.acceptTrackedChange(changeId)
      } else {
        await word.rejectTrackedChange(changeId)
      }
      await reload()
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Could not ${action} tracked change.`,
      )
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-label="Tracked changes">
      <div className="flex items-center justify-between">
        <span className="text-caption text-subtle">
          {items.length} tracked {items.length === 1 ? 'change' : 'changes'}
        </span>
        <Button
          size="sm"
          variant="secondary"
          disabled={loading || !word.isAvailable()}
          onClick={() => void reload()}
        >
          Refresh
        </Button>
      </div>

      {error ? (
        <p role="alert" className="text-caption text-danger">
          {error}
        </p>
      ) : null}

      {items.length === 0 ? (
        <p className="text-meta text-muted">
          No tracked changes found in the active Word document.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-2 rounded-lg border border-hairline bg-surface p-3"
            >
              <div className="flex items-center justify-between text-caption text-subtle">
                <span className="font-medium text-ink">{item.type}</span>
                <span>{item.author}</span>
              </div>
              <p className="text-meta text-ink">{item.text}</p>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => void handleAction(item.id, 'accept')}
                >
                  Accept
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleAction(item.id, 'reject')}
                >
                  Reject
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
