import {
  createContext,
  useCallback,
  useContext,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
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
import { ApiError } from './api'
import { confirmTwoFactorEnrolment } from './two-factor'

interface StaffStepUpRequest {
  retry: () => Promise<void>
  cancel: () => void
}

type EnqueueStaffStepUp = (request: StaffStepUpRequest) => void

const StaffStepUpContext = createContext<EnqueueStaffStepUp | null>(null)

export function useStaffStepUp() {
  const enqueue = useContext(StaffStepUpContext)
  return async function stepUp<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation()
    } catch (caught) {
      if (
        !(caught instanceof ApiError) ||
        caught.code !== 'release_step_up_required'
      ) {
        throw caught
      }
      if (!enqueue) {
        throw new Error('Staff step-up is unavailable on this screen.')
      }
      return await new Promise<T>((resolve, reject) => {
        enqueue({
          retry: async () => {
            try {
              resolve(await operation())
            } catch (error) {
              reject(error)
            }
          },
          cancel: () => reject(caught),
        })
      })
    }
  }
}

export function StaffStepUpProvider({ children }: { children: ReactNode }) {
  const [requests, setRequests] = useState<StaffStepUpRequest[]>([])

  const enqueue = useCallback((request: StaffStepUpRequest) => {
    setRequests((current) => [...current, request])
  }, [])

  function finish(request: StaffStepUpRequest) {
    setRequests((current) => current.filter((item) => item !== request))
  }

  const current = requests[0]
  return (
    <StaffStepUpContext.Provider value={enqueue}>
      {children}
      {current ? (
        <StaffStepUpDialog
          request={current}
          onFinished={() => finish(current)}
        />
      ) : null}
    </StaffStepUpContext.Provider>
  )
}

function StaffStepUpDialog({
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
      await request.retry()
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
