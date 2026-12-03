import type { JudgmentParagraph } from '@obiter/contracts'
import { apiFetch } from '../api'

interface JudgmentDocumentResponse {
  document?: { paragraphs?: JudgmentParagraph[] }
}

const pendingJudgments = new Map<string, Promise<JudgmentDocumentResponse>>()

function readJudgment(authorityId: string) {
  const pending = pendingJudgments.get(authorityId)
  if (pending) return pending
  const request = apiFetch<JudgmentDocumentResponse>(
    `/api/search/documents/${encodeURIComponent(authorityId)}`,
  ).finally(() => pendingJudgments.delete(authorityId))
  pendingJudgments.set(authorityId, request)
  return request
}

export async function readJudgmentParagraph(
  authorityId: string,
  paragraphNumber: number,
) {
  const response = await readJudgment(authorityId)
  const paragraphs = response.document?.paragraphs ?? []
  const start = paragraphs.findIndex(
    (item) => item.paragraphNumber === paragraphNumber,
  )
  if (start === -1) return null

  const parts: string[] = []
  for (let index = start; index < paragraphs.length; index += 1) {
    const paragraph = paragraphs[index]
    if (paragraph.paragraphNumber !== paragraphNumber) break
    parts.push(
      index > start && paragraph.label
        ? `${paragraph.label} ${paragraph.text}`
        : paragraph.text,
    )
  }
  return parts.join('\n')
}
