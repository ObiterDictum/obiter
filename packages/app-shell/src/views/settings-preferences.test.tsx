import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { ToastProvider } from '@obiter/ui'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { CommandPaletteProvider } from '../command-palette'
import { setPreferredEditor } from '../preferred-editor'
import { SHELL_STORAGE_KEY } from '../shell-preferences'
import { PreferencesSection } from './settings-preferences'

describe('PreferencesSection — Preferred editor', () => {
  beforeEach(() => {
    window.localStorage.clear()
    setPreferredEditor('obiter')
  })

  afterEach(() => {
    cleanup()
  })

  it('defaults to Obiter Editor and persists switching to Microsoft Word', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const rootRoute = createRootRoute()
    const indexRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: () => (
        <ToastProvider>
          <CommandPaletteProvider
            onToggleNav={() => {}}
            onToggleRightSlot={() => {}}
            onToggleFocusMode={() => {}}
          >
            <PreferencesSection active />
          </CommandPaletteProvider>
        </ToastProvider>
      ),
    })
    const router = createRouter({
      routeTree: rootRoute.addChildren([indexRoute]),
      history: createMemoryHistory({ initialEntries: ['/'] }),
    })

    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )

    const obiterBtn = await screen.findByRole('button', {
      name: 'Obiter Editor',
    })
    const wordBtn = screen.getByRole('button', { name: 'Microsoft Word' })

    expect(obiterBtn.getAttribute('aria-pressed')).toBe('true')
    expect(wordBtn.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(wordBtn)

    expect(wordBtn.getAttribute('aria-pressed')).toBe('true')
    expect(obiterBtn.getAttribute('aria-pressed')).toBe('false')
    expect(window.localStorage.getItem(SHELL_STORAGE_KEY.preferredEditor)).toBe(
      'word',
    )
  })
})
