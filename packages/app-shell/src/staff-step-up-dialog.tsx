import { useState, type FormEvent } from 'react'
import {
  Button,
  Dialog,
  DialogClose,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  Input,
} from '@obiter/ui'
import { confirmTwoFactorEnrolment } from './two-factor'
import type { StaffStepUpRequest } from './staff-step-up'

export function StaffStepUpDialog({
  request,
  onFinished,
}: {
  request: StaffStepUpRequest
  onFinished: () => void
}) {
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function confirm() {
    if (submitting || code.length !== 6) return
    setError(null)
    setSubmitting(true)
    try {
      const verified = await confirmTwoFactorEnrolment(code)
      if (!verified.ok) {
        setError(verified.message ?? 'That code did not work. Try again.')
        return
      }
      const retried = await request.retry()
      if (!retried) {
        setError('The staff action could not be completed.')
        return
      }
      onFinished()
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not verify your second factor.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  function cancel() {
    if (submitting) return
    request.cancel()
    onFinished()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void confirm()
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) cancel()
      }}
    >
      <DialogContent size="sm">
        <DialogTitle>Confirm staff action</DialogTitle>
        <DialogDescription>
          This staff action needs a fresh two-factor check before it can
          continue.
        </DialogDescription>
        {error ? (
          <p role="alert" className="mb-4 text-meta text-danger">
            {error}
          </p>
        ) : null}
        <form onSubmit={submit} noValidate>
          <Input
            label="Authenticator code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            required
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
          />
        </form>
        <DialogFooter>
          <DialogClose
            render={
              <Button variant="ghost" disabled={submitting}>
                Cancel
              </Button>
            }
          />
          <Button
            disabled={submitting || code.length !== 6}
            loading={submitting}
            onClick={() => void confirm()}
          >
            Verify and retry
          </Button>
        </DialogFooter>
        <DialogCloseButton />
      </DialogContent>
    </Dialog>
  )
}
