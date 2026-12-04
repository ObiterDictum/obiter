import type { JudgmentParagraph } from '@obiter/contracts'
import type { PlacedPage } from './judgment-pages'

const SECTION_SIZE = 60

export type JudgmentSection<T> = {
  entries: T[]
  pages?: { first: number; last: number }
}

export function judgmentSections<T extends { paragraph: JudgmentParagraph }>(
  entries: T[],
): JudgmentSection<T>[] {
  const sections: JudgmentSection<T>[] = []
  let current: T[] = []
  for (const entry of entries) {
    if (
      current.length >= SECTION_SIZE &&
      current.at(-1)?.paragraph.paragraphNumber !==
        entry.paragraph.paragraphNumber
    ) {
      sections.push({ entries: current })
      current = []
    }
    current.push(entry)
  }
  if (current.length) sections.push({ entries: current })
  return sections
}

export function judgmentPageSections<
  T extends { paragraph: JudgmentParagraph; at: number },
>(entries: T[], pages: PlacedPage[] | undefined): JudgmentSection<T>[] {
  const starts = new Map<number, number[]>()
  for (const page of pages ?? []) {
    const start = page.offset > 0 ? page.at + 1 : page.at
    starts.set(start, [...(starts.get(start) ?? []), page.page])
  }
  if (starts.size < 2) return judgmentSections(entries)
  const sections: JudgmentSection<T>[] = []
  let current: T[] = []
  let numbers: number[] = []
  let leading = false
  const close = () => {
    if (!current.length) return
    sections.push({
      entries: current,
      pages: numbers.length
        ? {
            first: leading ? 1 : Math.min(...numbers),
            last: Math.max(...numbers),
          }
        : undefined,
    })
  }
  for (const entry of entries) {
    const opened = starts.get(entry.at)
    if (opened && numbers.length) {
      close()
      current = []
      numbers = []
      leading = false
    }
    if (opened) numbers.push(...opened)
    else if (!numbers.length) leading = true
    current.push(entry)
  }
  close()
  return sections
}

export function sectionLabel(section: JudgmentSection<unknown> | undefined) {
  const pages = section?.pages
  if (!pages) return undefined
  return pages.first === pages.last
    ? `Page ${pages.first}`
    : `Pages ${pages.first}–${pages.last}`
}
