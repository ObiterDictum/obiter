import { expect, it } from 'bun:test'
import { MODEL_LABELS } from '@obiter/litura-inference'
import { mapRampartSpans } from '@obiter/redaction-policy'
import { categoryClasses, categoryLabel } from './span-copy'

it.each([...MODEL_LABELS])(
  'gives the model label %s a category the review screen can show',
  (label) => {
    const [span] = mapRampartSpans({
      text: 'Example',
      spans: [{ start: 0, end: 7, label, score: 0.9 }],
    })

    expect(categoryLabel[span!.category]).toBeTruthy()
    expect(categoryClasses[span!.category]).toBeTruthy()
  },
)
