import { useSyncExternalStore } from 'react'
import { SHELL_STORAGE_KEY } from './shell-preferences'

const subscribers = new Set<() => void>()
const fallbackState = new Map<string, boolean>()

function notify() {
  for (const subscriber of subscribers) subscriber()
}

const subscribe = (callback: () => void) => {
  subscribers.add(callback)
  return () => {
    subscribers.delete(callback)
  }
}

function readBooleanPreference(key: string): boolean {
  const cached = fallbackState.get(key)
  if (cached !== undefined) return cached
  try {
    return window.localStorage.getItem(key) === 'true'
  } catch {
    return false
  }
}

function writeBooleanPreference(key: string, enabled: boolean) {
  try {
    window.localStorage.setItem(key, String(enabled))
    fallbackState.delete(key)
  } catch {
    fallbackState.set(key, enabled)
  }
  notify()
}

export function setPassiveTimeTrailEnabled(enabled: boolean) {
  writeBooleanPreference(SHELL_STORAGE_KEY.passiveTimeTrail, enabled)
}

export function usePassiveTimeTrailEnabled(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => readBooleanPreference(SHELL_STORAGE_KEY.passiveTimeTrail),
    () => false,
  )
}

export function setClientExportPackEnabled(enabled: boolean) {
  writeBooleanPreference(SHELL_STORAGE_KEY.clientExportPack, enabled)
}

export function useClientExportPackEnabled(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => readBooleanPreference(SHELL_STORAGE_KEY.clientExportPack),
    () => false,
  )
}
