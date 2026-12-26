import type {
  DocumentEditResponse,
  DocumentTrackedChangeDecisionRequest,
} from '@scribo/contracts'

export type DocumentDecision = DocumentTrackedChangeDecisionRequest & {
  everything?: boolean
}

export type DocumentDecisionResponse = DocumentEditResponse & {
  undecidedIds?: string[]
}
