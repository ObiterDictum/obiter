import type { JudgmentParagraph } from '@obiter/contracts'
import { apiFetch } from '../api'

interface JudgmentDocumentResponse {
  document?: { paragraphs?: JudgmentParagraph[] }
}

export async function readJudgmentParagraph(
  authorityId: string,
  paragraphNumber: number,
) {
  const response = await apiFetch<JudgmentDocumentResponse>(
    `/api/search/documents/${encodeURIComponent(authorityId)}`,
  )
  const paragraph = response.document?.paragraphs?.find(
    (item) => item.paragraphNumber === paragraphNumber,
  )
  return paragraph?.text ?? null
}
