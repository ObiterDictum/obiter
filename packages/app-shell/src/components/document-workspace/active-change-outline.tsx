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
    if (!node || !host || key === '') return undefined
    let frame = 0
    let observer: MutationObserver | undefined
    let resizeObserver: ResizeObserver | undefined
    const draw = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const hostRect = host.getBoundingClientRect()
        const desk =
          host.querySelector<HTMLElement>('[data-document-desk]') ??
          host.querySelector<HTMLElement>('[data-scribo-editor]') ??
          host
        const deskRect = desk.getBoundingClientRect()
        node.style.left = `${String(deskRect.left - hostRect.left)}px`
        node.style.top = `${String(deskRect.top - hostRect.top)}px`
        node.style.width = `${String(deskRect.width)}px`
        node.style.height = `${String(deskRect.height)}px`
        const base = node.getBoundingClientRect()
        const rects = [
          ...host.querySelectorAll<HTMLElement>(
            '[data-inline-change][aria-current="true"]',
          ),
        ]
          .flatMap((element) => [...element.getClientRects()])
          .filter(
            (rect) =>
              rect.width > 0 &&
              rect.height > 0 &&
              rect.right > deskRect.left &&
              rect.left < deskRect.right &&
              rect.bottom > deskRect.top &&
              rect.top < deskRect.bottom,
          )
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
    const schedule = () => draw()
    document.addEventListener('scroll', schedule, true)
    window.addEventListener('resize', schedule)
    observer = new MutationObserver((records) => {
      if (
        records.every(
          (record) =>
            node.contains(record.target) ||
            (record.target instanceof Node && node.contains(record.target)),
        )
      )
        return
      draw()
    })
    observer.observe(host, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-current', 'style', 'class'],
    })
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(draw)
      resizeObserver.observe(host)
      const desk = host.querySelector('[data-document-desk]')
      if (desk) resizeObserver.observe(desk)
    }
    draw()
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
      observer?.disconnect()
      resizeObserver?.disconnect()
      node.replaceChildren()
    }
  }, [key])
  return <div ref={layer} className="srp-active-changes" aria-hidden />
}
