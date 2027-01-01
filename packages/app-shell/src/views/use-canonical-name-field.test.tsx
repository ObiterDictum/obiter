import '@obiter/test-dom'
import { afterEach, expect, it } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useCanonicalNameField } from './use-canonical-name-field'

interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function Harness({
  identity,
  canonical,
  save,
}: {
  identity: string
  canonical: string
  save: (name: string) => Promise<string>
}) {
  const field = useCanonicalNameField({
    identity,
    canonical,
    requiredMessage: 'Name is required.',
    failureMessage: 'Could not save.',
    save,
    focusField: () => undefined,
  })
  return (
    <div>
      <input
        aria-label="name"
        value={field.value}
        onChange={(event) => field.setValue(event.target.value)}
      />
      <button type="button" onClick={() => field.submit()}>
        save
      </button>
      <span data-testid="saved">{String(field.saved)}</span>
    </div>
  )
}

function nameInput() {
  return screen.getByLabelText<HTMLInputElement>('name')
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

it("never shows one person's typed name to the next person", async () => {
  const pending = deferred<string>()
  const save = vi.fn(() => pending.promise)
  const view = render(
    <Harness identity="usr_1" canonical="Old Name" save={save} />,
  )

  fireEvent.change(nameInput(), { target: { value: 'Draft For Old User' } })
  fireEvent.click(screen.getByRole('button', { name: 'save' }))

  view.rerender(
    <Harness identity="usr_9" canonical="Other User Name" save={save} />,
  )
  expect(nameInput().value).toBe('Other User Name')

  await act(async () => {
    pending.resolve('Draft For Old User')
  })
  expect(nameInput().value).toBe('Other User Name')
  expect(screen.getByTestId('saved').textContent).toBe('false')
})
