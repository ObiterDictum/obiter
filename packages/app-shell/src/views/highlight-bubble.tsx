import {
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from 'react'
import { useQuery } from '@tanstack/react-query'
import type { CreateMatterChronologyEventRequest } from '@obiter/contracts'
import { cn } from '@obiter/ui'
import {
  BookOpen,
  CalendarBlank,
  Check,
  CopySimple,
  Feather,
  X,
} from '@obiter/ui/icons'
import { AgentPanelContext } from '../agent-panel-toggle'
import { ApiError } from '../api'
import { currentUserQueryOptions } from '../current-user'
import { isModuleEnabled } from '../entitlements'
import { useCreateMatterChronologyEvent } from '../matter-chronology'

const MIN_SELECTION_LENGTH = 8
const EDGE_PADDING = 16
const TOP_THRESHOLD = 72
const BUBBLE_OFFSET = 10

type SelectionRect = {
  top: number
  bottom: number
  left: number
  width: number
}

type CapturedSelection = {
  text: string
  rect: SelectionRect
}

export type HighlightLogDatePayload = CreateMatterChronologyEventRequest & {
  sourceDocumentName: string
}

export type HighlightBubbleProps = {
  containerRef: RefObject<HTMLElement | null>
  matterId: string
  documentId: string
  documentName: string
  versionId?: string | null
  showPlaybook?: boolean
  onAskAgent?: (prompt: string, excerpt: string) => void
  onCheckPlaybook?: (prompt: string, excerpt: string) => void
  onLogDate?: (payload: HighlightLogDatePayload) => Promise<void> | void
}

function elementOf(node: Node | null): Element | null {
  if (!node) return null
  return node instanceof Element ? node : node.parentElement
}

function isExcludedTarget(element: Element | null): boolean {
  if (!element) return true
  return Boolean(
    element.closest('input, textarea, select, [role="toolbar"], aside'),
  )
}

function readSelection(
  container: HTMLElement | null,
  bubble: HTMLElement | null,
): CapturedSelection | null {
  if (!container || typeof window === 'undefined') return null
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null
  }
  const text = selection.toString().replace(/\s+/g, ' ').trim()
  if (text.length < MIN_SELECTION_LENGTH) return null

  const range = selection.getRangeAt(0)
  const anchorEl = elementOf(selection.anchorNode)
  const focusEl = elementOf(selection.focusNode)
  const ancestorEl = elementOf(range.commonAncestorContainer)

  if (
    bubble &&
    (bubble.contains(anchorEl) ||
      bubble.contains(focusEl) ||
      bubble.contains(ancestorEl))
  ) {
    return null
  }

  const scope =
    container.querySelector<HTMLElement>('[data-document-desk]') ?? container

  if (
    !anchorEl ||
    !focusEl ||
    !scope.contains(anchorEl) ||
    !scope.contains(focusEl) ||
    isExcludedTarget(anchorEl) ||
    isExcludedTarget(focusEl)
  ) {
    return null
  }

  const domRect = range.getBoundingClientRect()
  const rect: SelectionRect =
    domRect.width === 0 && domRect.height === 0 && range.getClientRects()[0]
      ? range.getClientRects()[0]
      : domRect

  return {
    text,
    rect: {
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
      width: rect.width,
    },
  }
}

function computePosition(rect: SelectionRect, expanded: boolean) {
  const viewportWidth = typeof window === 'undefined' ? 1280 : window.innerWidth
  const viewportHeight =
    typeof window === 'undefined' ? 800 : window.innerHeight
  const halfWidth = expanded ? 176 : 216
  const centerX = rect.left + rect.width / 2
  const minLeft = Math.min(halfWidth + EDGE_PADDING, viewportWidth / 2)
  const maxLeft = Math.max(
    viewportWidth - halfWidth - EDGE_PADDING,
    viewportWidth / 2,
  )
  const left = Math.min(Math.max(centerX, minLeft), maxLeft)
  const neededAbove = expanded ? 250 : TOP_THRESHOLD
  const placement =
    rect.top >= neededAbove || rect.bottom + neededAbove > viewportHeight
      ? ('above' as const)
      : ('below' as const)
  const top =
    placement === 'above'
      ? Math.max(EDGE_PADDING, rect.top - BUBBLE_OFFSET)
      : Math.min(viewportHeight - EDGE_PADDING, rect.bottom + BUBBLE_OFFSET)
  return { top, left, placement }
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

export function HighlightBubble({
  containerRef,
  matterId,
  documentId,
  documentName,
  versionId = null,
  showPlaybook,
  onAskAgent,
  onCheckPlaybook,
  onLogDate,
}: HighlightBubbleProps) {
  const { data: me } = useQuery({
    ...currentUserQueryOptions(),
    enabled: false,
  })
  const agentPanel = useContext(AgentPanelContext)
  const createEvent = useCreateMatterChronologyEvent(matterId)

  const bubbleRef = useRef<HTMLDivElement | null>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [captured, setCaptured] = useState<CapturedSelection | null>(null)
  const [copied, setCopied] = useState(false)
  const [logFormOpen, setLogFormOpen] = useState(false)
  const [eventDate, setEventDate] = useState(todayIsoDate)
  const [eventTitle, setEventTitle] = useState('')
  const [logError, setLogError] = useState<string | null>(null)
  const [submittingLog, setSubmittingLog] = useState(false)

  const playbookVisible = showPlaybook ?? isModuleEnabled(me, 'playbooks')

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  useEffect(() => {
    function syncSelection() {
      if (logFormOpen) return
      const next = readSelection(containerRef.current, bubbleRef.current)
      setCaptured(next)
      if (!next) setCopied(false)
    }

    function handleMouseDown(event: MouseEvent) {
      if (
        bubbleRef.current &&
        event.target instanceof Node &&
        bubbleRef.current.contains(event.target)
      ) {
        return
      }
      if (logFormOpen) {
        setLogFormOpen(false)
        setCaptured(null)
        setLogError(null)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setLogFormOpen(false)
      setCaptured(null)
      setCopied(false)
      setLogError(null)
    }

    document.addEventListener('mouseup', syncSelection)
    document.addEventListener('keyup', syncSelection)
    document.addEventListener('selectionchange', syncSelection)
    document.addEventListener('mousedown', handleMouseDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mouseup', syncSelection)
      document.removeEventListener('keyup', syncSelection)
      document.removeEventListener('selectionchange', syncSelection)
      document.removeEventListener('mousedown', handleMouseDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [containerRef, logFormOpen])

  if (!captured) return null

  const { top, left, placement } = computePosition(captured.rect, logFormOpen)

  function dismiss() {
    setCaptured(null)
    setLogFormOpen(false)
    setCopied(false)
    setLogError(null)
    window.getSelection()?.removeAllRanges()
  }

  function handleAskAgent() {
    if (!captured) return
    const prompt = `Regarding "${captured.text}" in ${documentName}: `
    if (onAskAgent) {
      onAskAgent(prompt, captured.text)
    } else {
      agentPanel?.openWithPrompt?.(prompt)
    }
    dismiss()
  }

  function handleCheckPlaybook() {
    if (!captured) return
    const prompt = `Check this clause from ${documentName} against our firm playbook: "${captured.text}"`
    if (onCheckPlaybook) {
      onCheckPlaybook(prompt, captured.text)
    } else {
      agentPanel?.openWithPrompt?.(prompt)
    }
    dismiss()
  }

  function handleCopyCitation() {
    if (!captured) return
    const citation = `"${captured.text}" — ${documentName}`
    const write = navigator.clipboard?.writeText
    if (write) {
      void write.call(navigator.clipboard, citation).catch(() => undefined)
    }
    setCopied(true)
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    copyTimerRef.current = setTimeout(() => setCopied(false), 1800)
  }

  function handleToggleLogForm() {
    setLogError(null)
    setEventDate(todayIsoDate())
    setEventTitle('')
    setLogFormOpen((open) => !open)
  }

  async function handleSubmitLogDate(event: FormEvent) {
    event.preventDefault()
    if (!captured || !eventDate.trim() || !eventTitle.trim()) return
    setLogError(null)
    setSubmittingLog(true)
    const request: CreateMatterChronologyEventRequest = {
      eventDate: eventDate.trim(),
      datePrecision: 'exact',
      category: 'event',
      title: eventTitle.trim(),
      summary: null,
      uncertain: false,
      uncertaintyNote: null,
      sourceDocumentId: documentId,
      sourceVersionId: versionId,
      sourceExcerpt: captured.text.slice(0, 1000),
    }
    try {
      if (onLogDate) {
        await onLogDate({ ...request, sourceDocumentName: documentName })
      } else {
        await createEvent.mutateAsync(request)
      }
      dismiss()
    } catch (cause) {
      setLogError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not save chronology event.',
      )
    } finally {
      setSubmittingLog(false)
    }
  }

  return (
    <div
      ref={bubbleRef}
      role="toolbar"
      aria-label="Selection actions"
      data-highlight-bubble
      style={{
        position: 'fixed',
        top,
        left,
        transform:
          placement === 'above'
            ? 'translate(-50%, -100%)'
            : 'translate(-50%, 0)',
      }}
      className="z-50 flex flex-col items-center gap-2"
    >
      <div className="flex items-center rounded-lg border border-white/12 bg-ink px-1 py-1 text-surface shadow-md">
        <BubbleButton
          onClick={handleAskAgent}
          icon={<Feather size={14} aria-hidden className="shrink-0" />}
          label="Ask Agent"
        />
        {playbookVisible ? (
          <>
            <BubbleDivider />
            <BubbleButton
              onClick={handleCheckPlaybook}
              icon={<BookOpen size={14} aria-hidden className="shrink-0" />}
              label="Check Playbook"
            />
          </>
        ) : null}
        <BubbleDivider />
        <BubbleButton
          onClick={handleToggleLogForm}
          pressed={logFormOpen}
          icon={<CalendarBlank size={14} aria-hidden className="shrink-0" />}
          label="Log date"
        />
        <BubbleDivider />
        <BubbleButton
          onClick={handleCopyCitation}
          icon={
            copied ? (
              <Check size={14} aria-hidden className="shrink-0" />
            ) : (
              <CopySimple size={14} aria-hidden className="shrink-0" />
            )
          }
          label={copied ? 'Copied' : 'Copy citation'}
        />
      </div>

      {logFormOpen ? (
        <form
          onSubmit={(event) => void handleSubmitLogDate(event)}
          className="flex w-80 flex-col gap-2.5 rounded-lg border border-line-strong bg-raised p-3 text-ink shadow-md"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-caption font-medium text-ink">
              Log to chronology · {documentName}
            </span>
            <button
              type="button"
              aria-label="Close log date form"
              onClick={() => setLogFormOpen(false)}
              className="grid size-6 shrink-0 place-items-center rounded text-muted hover:bg-hover hover:text-ink"
            >
              <X size={13} aria-hidden />
            </button>
          </div>
          <p className="line-clamp-2 rounded bg-surface px-2 py-1.5 text-caption text-muted">
            “{captured.text}”
          </p>
          <div className="grid grid-cols-[132px_1fr] gap-2">
            <input
              type="date"
              aria-label="Event date"
              value={eventDate}
              onChange={(event) => setEventDate(event.target.value)}
              required
              className="h-8 rounded-md border border-line bg-surface px-2 text-caption text-ink focus-visible:outline-2 focus-visible:outline-ring"
            />
            <input
              type="text"
              aria-label="Event title"
              placeholder="Event title"
              value={eventTitle}
              onChange={(event) => setEventTitle(event.target.value)}
              required
              className="h-8 min-w-0 rounded-md border border-line bg-surface px-2.5 text-caption text-ink placeholder:text-subtle focus-visible:outline-2 focus-visible:outline-ring"
            />
          </div>
          {logError ? (
            <p role="alert" className="text-caption text-danger">
              {logError}
            </p>
          ) : null}
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setLogFormOpen(false)}
              className="h-7 rounded-md px-2.5 text-caption text-muted hover:bg-hover hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                submittingLog ||
                createEvent.isPending ||
                !eventDate.trim() ||
                !eventTitle.trim()
              }
              className="h-7 rounded-md bg-brand px-2.5 text-caption font-medium text-brand-fg hover:bg-brand-hover disabled:opacity-45"
            >
              {submittingLog || createEvent.isPending
                ? 'Saving…'
                : 'Save event'}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  )
}

function BubbleButton({
  icon,
  label,
  onClick,
  pressed,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
  pressed?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring',
        pressed ? 'bg-surface/15 text-surface' : 'hover:bg-surface/12',
      )}
    >
      {icon}
      <span>{label}</span>
    </button>
  )
}

function BubbleDivider() {
  return <span aria-hidden className="mx-0.5 h-3.5 w-px bg-surface/20" />
}
