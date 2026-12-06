import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { ApiError } from './api'

export interface StaffStepUpRequest {
  id: number
  retry: () => Promise<boolean>
  cancel: () => void
}

interface StaffStepUpOperation {
  retry: () => Promise<boolean>
  cancel: () => void
}

type EnqueueStaffStepUp = (request: StaffStepUpOperation) => void
type LoadStaffStepUpDialog = () => Promise<
  typeof import('./staff-step-up-dialog')
>

interface StaffStepUpContextValue {
  enqueue: EnqueueStaffStepUp
  loadDialog: LoadStaffStepUpDialog
}

const StaffStepUpContext = createContext<StaffStepUpContextValue | null>(null)

const loadStaffStepUpDialog: LoadStaffStepUpDialog = () =>
  import('./staff-step-up-dialog')

const StaffStepUpDialogLazy = lazy(async () => {
  const module = await loadStaffStepUpDialog()
  return { default: module.StaffStepUpDialog }
})

export function useStaffStepUp() {
  const stepUpContext = useContext(StaffStepUpContext)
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
      if (!stepUpContext) {
        throw new Error('Staff step-up is unavailable on this screen.')
      }
      try {
        await stepUpContext.loadDialog()
      } catch {
        throw new Error('Could not load the staff step-up prompt. Try again.')
      }
      return await new Promise<T>((resolve, reject) => {
        stepUpContext.enqueue({
          retry: async () => {
            try {
              resolve(await operation())
              return true
            } catch (error) {
              reject(error)
              return false
            }
          },
          cancel: () => reject(caught),
        })
      })
    }
  }
}

export function StaffStepUpProvider({
  children,
  loadDialog = loadStaffStepUpDialog,
}: {
  children: ReactNode
  loadDialog?: LoadStaffStepUpDialog
}) {
  const [requests, setRequests] = useState<StaffStepUpRequest[]>([])
  const nextRequestId = useRef(1)

  const enqueue = useCallback((operation: StaffStepUpOperation) => {
    const request = { ...operation, id: nextRequestId.current++ }
    setRequests((current) => [...current, request])
  }, [])
  const context = useMemo(
    () => ({ enqueue, loadDialog }),
    [enqueue, loadDialog],
  )

  function finish(request: StaffStepUpRequest) {
    setRequests((current) => current.filter((item) => item !== request))
  }

  const current = requests[0]
  return (
    <StaffStepUpContext.Provider value={context}>
      {children}
      {current ? (
        <Suspense fallback={null}>
          <StaffStepUpDialogLazy
            key={current.id}
            request={current}
            onFinished={() => finish(current)}
          />
        </Suspense>
      ) : null}
    </StaffStepUpContext.Provider>
  )
}
