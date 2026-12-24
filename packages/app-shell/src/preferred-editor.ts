import { useSyncExternalStore } from 'react'
import { SHELL_STORAGE_KEY } from './shell-preferences'

export type PreferredEditor = 'obiter' | 'word' | 'scribo'

const subscribers = new Set<() => void>()
let chosen: PreferredEditor | null = null

function readPreferredEditor(): PreferredEditor {
  if (chosen) return chosen
  try {
    const stored = window.localStorage.getItem(
      SHELL_STORAGE_KEY.preferredEditor,
    )
    return stored === 'word' || stored === 'scribo' ? stored : 'obiter'
  } catch {
    return 'obiter'
  }
}

function notify() {
  for (const subscriber of subscribers) subscriber()
}

export function setPreferredEditor(editor: PreferredEditor) {
  try {
    window.localStorage.setItem(SHELL_STORAGE_KEY.preferredEditor, editor)
    chosen = null
  } catch {
    chosen = editor
  }
  notify()
}

const subscribe = (callback: () => void) => {
  subscribers.add(callback)
  return () => {
    subscribers.delete(callback)
  }
}

export function usePreferredEditor(): PreferredEditor {
  return useSyncExternalStore(subscribe, readPreferredEditor, () => 'obiter')
}
