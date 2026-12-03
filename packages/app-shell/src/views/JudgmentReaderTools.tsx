import { judgmentTarget } from './judgment-pages'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button, Input, useToast } from '@obiter/ui'
import type { ReactNode } from 'react'
import { readJudgmentSelection } from './judgment-selection'

type Quote = ReturnType<typeof readJudgmentSelection>

export function JudgmentReaderTools({
  children,
  name,
  citation,
  clearSearch,
  searchControl,
  revealTarget,
}: {
  searchControl?: ReactNode
  children: ReactNode
  name: string
  citation: string | null
  clearSearch: () => void
  revealTarget?: (id: string) => boolean
}) {
  const root = useRef<HTMLDivElement>(null)
  const [number, setNumber] = useState('')
  const [error, setError] = useState('')
  const [quote, setQuote] = useState<Quote>(null)
  const { toast } = useToast()
  const [jump, setJump] = useState<{
    id: string
    value: string
    writeHash: boolean
  } | null>(null)
  function go(id: string | null, value: string) {
    const paragraph = root.current?.querySelector<HTMLElement>(`[id="${id}"]`)
    if (!paragraph) {
      setError(
        `No ${value.startsWith('p.') ? 'page' : 'paragraph'} ${value.replace(/^p\.\s*/, '')}`,
      )
      return false
    }
    setError('')
    paragraph.scrollIntoView({ block: 'center' })
    paragraph.focus({ preventScroll: true })
    paragraph.animate?.(
      [
        { backgroundColor: 'var(--color-brand-soft)' },
        { backgroundColor: 'transparent' },
      ],
      { duration: 1600 },
    )
    return true
  }
  useEffect(() => {
    if (!jump) return
    if (go(jump.id, jump.value) && jump.writeHash)
      window.history.replaceState(window.history.state, '', `#${jump.id}`)
  }, [jump])

  const hash = useEffectEvent(() => {
    const match = /^#((para|page|opinion)-(\d+))$/.exec(window.location.hash)
    if (!match) return
    const [, id, kind, number] = match
    const value = kind === 'page' ? `p. ${number}` : number
    if (revealTarget?.(id)) setJump({ id, value, writeHash: false })
    else if (kind !== 'opinion') go(id, value)
  })
  useEffect(() => {
    const handleHash = () => hash()
    handleHash()
    window.addEventListener('hashchange', handleHash)
    let active = true
    let revision = 0
    const selection = async () => {
      const current = ++revision
      const tools = await import('./judgment-selection')
      if (active && current === revision && root.current)
        setQuote(tools.readJudgmentSelection(root.current))
    }
    const dismiss = () => setQuote(null)
    document.addEventListener('selectionchange', selection)
    window.addEventListener('scroll', dismiss, true)
    return () => {
      active = false
      window.removeEventListener('hashchange', handleHash)
      document.removeEventListener('selectionchange', selection)
      window.removeEventListener('scroll', dismiss, true)
    }
  }, [])
  async function copy() {
    if (!quote) return
    try {
      const tools = await import('./judgment-selection')
      await tools.copyJudgmentSelection(name, citation, quote)
      toast({ title: 'Copied' })
      setQuote(null)
    } catch {
      toast({
        title: 'Could not copy',
        description: 'Check clipboard permissions and try again.',
      })
    }
  }
  return (
    <div
      ref={root}
      className="flex min-w-0 flex-col gap-4"
      onCopy={(event) => {
        const clipboard = event.clipboardData
        const selection = window.getSelection()
        if (!selection?.rangeCount || !root.current) return
        const range = selection.getRangeAt(0)
        if (
          !Array.from(
            root.current.querySelectorAll('[data-judgment-note]'),
          ).some((note) => range.intersectsNode(note))
        )
          return
        event.preventDefault()
        const selected = readJudgmentSelection(root.current)
        if (selected) clipboard.setData('text/plain', selected.text)
      }}
    >
      <div className="flex flex-wrap items-center gap-3">
        {searchControl}
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            clearSearch()
            const id = judgmentTarget(number)
            if (!id) {
              go(null, number)
              return
            }
            revealTarget?.(id)
            setJump({ id, value: number, writeHash: true })
          }}
        >
          <label htmlFor="judgment-paragraph" className="text-meta text-muted">
            Go to ¶
          </label>
          <Input
            id="judgment-paragraph"
            aria-label="Go to paragraph"
            type="text"
            value={number}
            onChange={(event) => setNumber(event.target.value)}
            className="w-24"
          />
          <span role="status" className="text-meta text-muted">
            {error}
          </span>
        </form>
      </div>
      {children}
      {quote ? (
        <div
          className="fixed z-50"
          style={{ left: quote.left, top: quote.top }}
          onMouseDown={(event) => event.preventDefault()}
        >
          <Button onClick={() => void copy()}>Copy quote with citation</Button>
        </div>
      ) : null}
    </div>
  )
}
