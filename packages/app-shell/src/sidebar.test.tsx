import '@obiter/test-dom'
import { afterEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import type { RedactionRunStatus, VerificationRun } from '@obiter/contracts'
import type { MatterRecord } from './matters'
import { Sidebar } from './sidebar'
import { SidebarRail } from './sidebar-rail'

const mocks = vi.hoisted(() => ({
  matters: [] as MatterRecord[],
  runs: [] as Array<{ id: string; status: RedactionRunStatus }>,
  verificationRuns: [] as VerificationRun[],
}))

const toggleClicks: string[] = []
const collapseClicks: string[] = []

const mattersModule = { ...(await import('./matters')) }
mock.module('./matters', () => ({
  ...mattersModule,
  useMattersList: () => ({ data: mocks.matters }),
}))
const redactionModule = { ...(await import('./redaction-runs')) }
mock.module('./redaction-runs', () => ({
  ...redactionModule,
  useRedactionRunsList: () => ({ data: { runs: mocks.runs } }),
}))
const verificationModule = { ...(await import('./verification-runs')) }
mock.module('./verification-runs', () => ({
  ...verificationModule,
  useOrganisationVerificationRuns: () => ({ runs: mocks.verificationRuns }),
}))

const accountMenuModule = { ...(await import('./account-menu')) }
mock.module('./account-menu', () => ({
  ...accountMenuModule,
  AccountMenu: () => null,
}))

const paletteOpens: HTMLElement[] = []
const commandPaletteModule = { ...(await import('./command-palette')) }
mock.module('./command-palette', () => ({
  ...commandPaletteModule,
  useCommandPalette: () => (trigger?: HTMLElement | null) => {
    if (trigger) paletteOpens.push(trigger)
  },
}))

function renderSidebar(
  path = '/',
  variant: 'full' | 'rail' = 'full',
  rightSlotOpen = false,
) {
  window.localStorage.setItem('obiter.rightSlot.open', String(rightSlotOpen))
  const rootRoute = createRootRoute()
  const sidebar = () =>
    variant === 'full' ? (
      <Sidebar
        orgName="Harrington Vale LLP"
        platform="web"
        onCollapse={() => collapseClicks.push('collapse')}
      />
    ) : (
      <SidebarRail
        platform="web"
        onExpand={() => collapseClicks.push('expand')}
      />
    )
  const routes = [
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/',
      component: sidebar,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/matters/$matterId',
      component: sidebar,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/matters',
      component: sidebar,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/settings',
      component: sidebar,
    }),
  ]
  const router = createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient: new QueryClient() },
  })
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

afterEach(() => {
  cleanup()
  mocks.matters = []
  mocks.runs = []
  mocks.verificationRuns = []
  toggleClicks.length = 0
  collapseClicks.length = 0
  paletteOpens.length = 0
  window.localStorage.clear()
})

describe('Sidebar', () => {
  it('orders the modules with Home first and links Agent to its window', async () => {
    renderSidebar('/')
    const nav = await screen.findByRole('navigation', { name: 'Workspace' })
    const rows = Array.from(nav.querySelectorAll('ul:first-of-type > li')).map(
      (item) => item.querySelector('a, button')?.getAttribute('aria-label'),
    )
    expect(rows).toEqual([
      'Home',
      expect.stringMatching(/^Matters/),
      'Search',
      'Map',
      expect.stringMatching(/^Verify/),
      expect.stringMatching(/^Redact/),
      'Playbooks',
      'Agent',
    ])

    const agent = screen.getByRole('link', { name: 'Agent' })
    expect(agent.textContent).toBe('Agent')
    expect(agent.getAttribute('href')).toBe('/agent')
    expect(agent.getAttribute('aria-controls')).toBeNull()
    fireEvent.click(agent)
    expect(toggleClicks).toEqual([])
  })
})
