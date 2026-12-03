import type { JudgmentParagraph } from '@obiter/contracts'

const SECTION_SIZE = 60

export function judgmentSections<T extends { paragraph: JudgmentParagraph }>(
  entries: T[],
) {
  const sections: T[][] = []
  let current: T[] = []
  for (const entry of entries) {
    if (
      current.length >= SECTION_SIZE &&
      current.at(-1)?.paragraph.paragraphNumber !==
        entry.paragraph.paragraphNumber
    ) {
      sections.push(current)
      current = []
    }
    current.push(entry)
  }
  if (current.length) sections.push(current)
  return sections
}
