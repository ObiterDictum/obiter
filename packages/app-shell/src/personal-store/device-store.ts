import { queryOptions, useQuery } from '@tanstack/react-query'
import { openPersonalStore, type PersonalStore } from './store'

const STORE_FILE = 'obiter-personal-store.sqlite3'

let opening: Promise<PersonalStore> | null = null

export function devicePersonalStore() {
  opening ??= openDeviceStore()
  return opening
}

async function openDeviceStore() {
  const [{ openWorkerDriver }, { contentKey }, { readJudgmentParagraph }] =
    await Promise.all([
      import('./engine'),
      import('./keys'),
      import('./judgment'),
    ])
  const key = await contentKey()
  const driver = await openWorkerDriver(STORE_FILE)
  return openPersonalStore({
    driver,
    key,
    readParagraph: readJudgmentParagraph,
  })
}

export const personalStoreQueryOptions = queryOptions({
  queryKey: ['personal-store'],
  queryFn: devicePersonalStore,
  staleTime: Infinity,
  gcTime: Infinity,
  retry: false,
})

export function usePersonalStore() {
  return useQuery({
    ...personalStoreQueryOptions,
    enabled: typeof window !== 'undefined',
  })
}
