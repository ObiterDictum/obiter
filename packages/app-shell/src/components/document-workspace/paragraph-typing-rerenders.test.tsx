import '@obiter/test-dom'
import { expect, it, mock } from 'bun:test'
import { render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import type {
  DocumentChangeWire,
  DocumentRelationshipWire,
  DocumentStyleWire,
} from '@obiter/contracts'

const actualParagraph = { ...(await import('./model-paragraph')) }
type ParagraphProps = ComponentProps<typeof actualParagraph.ModelParagraphInner>

const paragraphRenders = new Map<string, number>()
const latestParagraphProps = new Map<string, ParagraphProps>()

mock.module('./model-paragraph', () => ({
  ...actualParagraph,
  ModelParagraphInner: (props: ParagraphProps) => {
    paragraphRenders.set(
      props.paragraph.id,
      (paragraphRenders.get(props.paragraph.id) ?? 0) + 1,
    )
    latestParagraphProps.set(props.paragraph.id, props)
    return actualParagraph.ModelParagraphInner(props)
  },
}))

const { paragraph } = await import('./docx-workspace-harness')
const { ModelParagraph } = await import('./model-paragraph-memo')

const NO_CHANGES: DocumentChangeWire[] = []
const NO_STYLES: DocumentStyleWire[] = []
const NO_RELATIONSHIPS: DocumentRelationshipWire[] = []
const NO_IMAGE_URLS: Record<string, string> = {}
const NO_DRAFTS: Record<string, string> = {}
const noop = () => undefined

const draftParagraphs = [paragraph('a', 'Alpha'), paragraph('b', 'Bravo')]

function Body({
  drafts,
  selectedId,
  onSelect = noop,
}: {
  drafts: Record<string, string>
  selectedId: string
  onSelect?: (paragraphId: string, offset?: number) => void
}) {
  return (
    <>
      {draftParagraphs.map((item) => (
        <ModelParagraph
          key={item.id}
          paragraph={item}
          changes={NO_CHANGES}
          selected={item.id === selectedId}
          onSelectParagraph={onSelect}
          drafts={drafts}
          storyPartName="word/document.xml"
          relationships={NO_RELATIONSHIPS}
          imageUrls={NO_IMAGE_URLS}
          styles={NO_STYLES}
        />
      ))}
    </>
  )
}

it('a non-selected paragraph shows its own draft change', () => {
  const view = render(<Body drafts={NO_DRAFTS} selectedId="b" />)
  expect(screen.getByText('Alpha')).toBeDefined()
  view.rerender(<Body drafts={{ 'a-r': 'Alpha changed' }} selectedId="b" />)
  expect(screen.getByText('Alpha changed')).toBeDefined()
  expect(screen.queryByText('Alpha')).toBeNull()
})
