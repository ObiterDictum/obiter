import { useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'

const prefix = 'obiter.signed-out.'
const changed = 'obiter-session-change'
let sessionId: string | undefined
let generation = 0
const local = new Map<string, string>()

function status(id: string | undefined) {
  if (!id || typeof window === 'undefined') return null
  try {
    return local.get(id) ?? window.localStorage.getItem(prefix + id)
  } catch {
    return local.get(id) ?? null
  }
}

function publish(id: string, value: string | null) {
  generation++
  if (value) local.set(id, value)
  else local.delete(id)
  try {
    if (value) window.localStorage.setItem(prefix + id, value)
    else window.localStorage.removeItem(prefix + id)
    local.delete(id)
  } catch {}
  window.dispatchEvent(new Event(changed))
}

export function beginDraftSignOut(id: string | undefined) {
  const key = id ?? sessionId
  if (!key) {
    generation++
    return () => {
      generation++
    }
  }
  const pending = 'pending:' + String(Date.now() + 30_000)
  publish(key, pending)
  return (success: boolean) => {
    if (success) publish(key, 'closed')
    else if (status(key) === pending) publish(key, null)
  }
}

export function draftSessionBlocked() {
  return Boolean(status(sessionId))
}

export function currentUserRequest() {
  const started = generation
  const id = sessionId
  const marker = status(id)
  // Only an account request started after the sign-out deadline can recover a crashed tab.
  const expired =
    marker === 'pending' ||
    (marker?.startsWith('pending:') && Number(marker.slice(8)) <= Date.now())
  return (authenticated = true) => {
    if (generation !== started || (id && id !== sessionId)) return false
    if (id && expired && status(id) === marker) {
      publish(id, authenticated ? null : 'closed')
      return true
    }
    return !status(id ?? sessionId)
  }
}

export function useClosedDraftSession(id: string | undefined) {
  const client = useQueryClient()
  return useSyncExternalStore(
    (notify) => {
      if (id) sessionId = id
      function update() {
        if (status(id) === 'closed') client.clear()
        notify()
      }
      function storage(event: StorageEvent) {
        if (!id || event.key !== prefix + id) return
        generation++
        update()
      }
      window.addEventListener('storage', storage)
      window.addEventListener(changed, update)
      return () => {
        window.removeEventListener('storage', storage)
        window.removeEventListener(changed, update)
      }
    },
    () => status(id) === 'closed',
    () => false,
  )
}
