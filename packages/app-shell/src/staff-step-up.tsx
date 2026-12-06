import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from 'react'
import { ApiError } from './api'

interface StaffStepUpRequest {
  retry: () => Promise<void>
  cancel: () => void
}

type EnqueueStaffStepUp = (request: StaffStepUpRequest) => void

const StaffStepUpContext = createContext<EnqueueStaffStepUp | null>(null)

const StaffStepUpDialogLazy = lazy(() =>
  import('./staff-step-up-dialog').then((module) => ({
    default: module.StaffStepUpDialog,
  })),
)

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
        <Suspense fallback={null}>
          <StaffStepUpDialogLazy
            request={current}
            onFinished={() => finish(current)}
          />
        </Suspense>
      ) : null}
    </StaffStepUpContext.Provider>
  )
}
