import { useEffect, useRef } from 'react'

export type ActiveChangeRect = {
  left: number
  top: number
  right: number
  bottom: number
}

export function mergeActiveChangeRects(rects: readonly ActiveChangeRect[]) {
  const merged: ActiveChangeRect[] = []
  for (const rect of [...rects].sort(
    (left, right) => left.top - right.top || left.left - right.left,
  )) {
    const box = merged.find(
      (candidate) =>
        Math.abs(candidate.top - rect.top) <= 2 &&
        Math.abs(candidate.bottom - rect.bottom) <= 2 &&
        rect.left <= candidate.right + 2 &&
        rect.right >= candidate.left - 2,
    )
    if (box) {
      box.left = Math.min(box.left, rect.left)
      box.top = Math.min(box.top, rect.top)
      box.right = Math.max(box.right, rect.right)
      box.bottom = Math.max(box.bottom, rect.bottom)
    } else {
      merged.push({ ...rect })
    }
  }
  return merged
}

export function ActiveChangeOutline({
  activeChangeIds,
}: {
  activeChangeIds: readonly string[]
}) {
  const layer = useRef<HTMLDivElement>(null)
  const key = activeChangeIds.join(',')
  useEffect(() => {
    const node = layer.current
    const host = node?.parentElement
    const editor = host?.querySelector('[data-scribo-editor]')
    if (!node || !host || !editor) return undefined
    let frame = 0
    const draw = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const base = node.getBoundingClientRect()
        const rects = [
          ...host.querySelectorAll<HTMLElement>(
            '[data-inline-change][aria-current="true"]',
          ),
        ]
          .flatMap((element) => [...element.getClientRects()])
          .filter((rect) => rect.width > 0 && rect.height > 0)
          .map((rect) => ({
            left: rect.left - base.left,
            top: rect.top - base.top,
            right: rect.right - base.left,
            bottom: rect.bottom - base.top,
          }))
        node.replaceChildren(
          ...mergeActiveChangeRects(rects).map((box) => {
            const outline = document.createElement('div')
            outline.className = 'srp-active-change-outline'
            outline.style.left = `${String(box.left - 3)}px`
            outline.style.top = `${String(box.top - 3)}px`
            outline.style.width = `${String(box.right - box.left + 6)}px`
            outline.style.height = `${String(box.bottom - box.top + 6)}px`
            return outline
          }),
        )
      })
    }
    draw()
    const onScrollOrResize = () => draw()
    document.addEventListener('scroll', onScrollOrResize, true)
    window.addEventListener('resize', onScrollOrResize)
    const observer = new MutationObserver(draw)
    observer.observe(editor, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-current', 'style', 'class'],
    })
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('scroll', onScrollOrResize, true)
      window.removeEventListener('resize', onScrollOrResize)
      observer.disconnect()
      node.replaceChildren()
    }
  }, [key])
  return <div ref={layer} className="srp-active-changes" aria-hidden />
}
