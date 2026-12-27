import { useState } from 'react'
import { Button } from '@obiter/ui'
import type { DraftState } from '../../document-draft-state'
import { runsText } from '../../document-model-text'
import { insertPlainText } from '../../document-story-flow'

function ownText(state: DraftState) {
  return [
    ...Object.values(state.drafts),
    ...Object.values(state.extraRuns).map(runsText),
    ...state.inserts.map(insertPlainText),
  ].filter((text) => text.trim())
}

export function DraftOwnText({ states }: { states: readonly DraftState[] }) {
  const [notice, setNotice] = useState('')
  const text = states.flatMap(ownText).join('\n\n')
  async function copyText() {
    try {
      await navigator.clipboard.writeText(text)
      setNotice('Copied.')
    } catch {
      setNotice('Select the text to copy it.')
    }
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 text-body text-ink">
      <p className="text-meta text-muted">
        The earlier version can’t be opened.{' '}
        {text
          ? 'This is the text in your draft, without deletions or formatting.'
          : 'This draft holds no editable text.'}
      </p>
      {text ? (
        <>
          <div
            role="region"
            aria-label="Text from your draft"
            tabIndex={0}
            className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap"
          >
            {text}
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="md"
              variant="secondary"
              onClick={() => void copyText()}
            >
              Copy text
            </Button>
            <span role="status" className="text-meta text-muted">
              {notice}
            </span>
          </div>
        </>
      ) : null}
    </div>
  )
}
