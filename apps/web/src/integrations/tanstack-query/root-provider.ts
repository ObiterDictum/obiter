import { createObiterQueryClient } from '@obiter/app-shell'

export function getContext() {
  return {
    queryClient: createObiterQueryClient(),
  }
}
