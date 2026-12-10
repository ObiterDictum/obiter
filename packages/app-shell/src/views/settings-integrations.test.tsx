import '@obiter/test-dom'
import { afterEach, beforeEach, expect, it } from 'bun:test'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import type { MeResponse } from '@obiter/contracts'
import { IntegrationsSection } from './settings-integrations'

const OWNER_ME: MeResponse = {
  user: {
    id: 'usr_1',
    email: 'owner@firm.example',
    name: 'Owner',
    role: 'owner',
  },
  organisation: {
    id: 'org_1',
    name: 'Harrington Vale LLP',
    plan: 'private_beta',
  },
}

const MEMBER_ME: MeResponse = {
  user: {
    id: 'usr_2',
    email: 'member@firm.example',
    name: 'Member',
    role: 'member',
  },
  organisation: OWNER_ME.organisation,
}

function renderIntegrations(
  me: MeResponse = OWNER_ME,
  url = '/settings?section=integrations',
) {
  const rootRoute = createRootRoute()
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/settings',
    component: () => <IntegrationsSection me={me} />,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([settingsRoute]),
    history: createMemoryHistory({ initialEntries: [url] }),
  })
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const originalFetch = globalThis.fetch

beforeEach(() => {
  globalThis.fetch = Object.assign(
    async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 'not_found',
            message: 'Not found',
            requestId: 'req_1',
          },
        }),
        { status: 404 },
      ),
    { preconnect: () => {} },
  )
})

afterEach(() => {
  globalThis.fetch = originalFetch
  cleanup()
})

function card(name: string) {
  const heading = screen.getByRole('heading', { name, level: 4 })
  const item = heading.closest('li')
  if (!item) throw new Error(`Missing card for ${name}`)
  return within(item)
}

function filterRow() {
  return within(screen.getByRole('group', { name: 'Filter integrations' }))
}

function searchField() {
  return screen.getByRole('searchbox', { name: 'Search integrations' })
}

it('groups every integration and marks Slack as planned', async () => {
  renderIntegrations()
  expect(await screen.findByRole('heading', { name: 'Team chat' })).toBeTruthy()
  for (const group of [
    'Email and calendar',
    'Documents and storage',
    'Practice management',
    'Signing',
    'Public sources',
  ]) {
    expect(screen.getByRole('heading', { name: group })).toBeTruthy()
  }
  expect(card('Slack').getByText('Planned')).toBeTruthy()
  expect(
    card('Slack').queryByRole('link', { name: 'Connect Slack' }),
  ).toBeNull()
})

it('marks a planned integration and offers it no Connect action', async () => {
  renderIntegrations()
  await screen.findByRole('link', { name: 'Open Microsoft Outlook' })
  expect(card('Microsoft Outlook').getByText('Planned')).toBeTruthy()
  expect(
    card('Microsoft Outlook').queryByRole('link', {
      name: 'Connect Microsoft Outlook',
    }),
  ).toBeNull()
})

it('filters the directory by status', async () => {
  renderIntegrations()
  await screen.findByRole('link', { name: 'Open Slack' })

  fireEvent.click(filterRow().getByRole('button', { name: 'Connected' }))
  expect(screen.getByText('No integrations are connected yet.')).toBeTruthy()

  fireEvent.click(filterRow().getByRole('button', { name: 'Available' }))
  expect(
    screen.getByRole('heading', { name: 'Discord', level: 4 }),
  ).toBeTruthy()
  expect(screen.queryByRole('heading', { name: 'Slack', level: 4 })).toBeNull()

  fireEvent.click(filterRow().getByRole('button', { name: 'Planned' }))
  expect(screen.getByRole('heading', { name: 'Slack', level: 4 })).toBeTruthy()
})

it('filters the directory by name', async () => {
  renderIntegrations()
  await screen.findByRole('link', { name: 'Open Slack' })

  fireEvent.change(searchField(), { target: { value: 'drive' } })
  expect(
    screen.getByRole('heading', { name: 'Google Drive', level: 4 }),
  ).toBeTruthy()
  expect(screen.queryByRole('heading', { name: 'Slack', level: 4 })).toBeNull()

  fireEvent.change(searchField(), { target: { value: 'nothing here' } })
  expect(screen.getByText('Nothing matches “nothing here”.')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Show all integrations' }))
  expect(screen.getByRole('heading', { name: 'Slack', level: 4 })).toBeTruthy()
})

it('opens a planned integration from its card with every toggle disabled and the Planned header', async () => {
  renderIntegrations()
  fireEvent.click(
    await screen.findByRole('link', { name: 'Open Microsoft Outlook' }),
  )

  expect(
    await screen.findByRole('heading', { name: 'Microsoft Outlook', level: 2 }),
  ).toBeTruthy()
  expect(screen.getByText('Planned. Not available yet.')).toBeTruthy()
  expect(screen.getByText('What the agent can do')).toBeTruthy()
  expect(screen.getByText('Read mail it is given')).toBeTruthy()
  const switches = screen.getAllByRole('switch')
  expect(switches.length).toBe(4)
  for (const toggle of switches) {
    expect(toggle.getAttribute('aria-disabled')).toBe('true')
    expect(toggle.getAttribute('tabindex')).toBe('-1')
  }
  expect(
    screen.getByText(
      'Every action the agent takes through this integration is recorded in the matter history.',
    ),
  ).toBeTruthy()
  expect(
    screen.getByText(
      'The subject, body and attachments of the threads you give it.',
    ),
  ).toBeTruthy()
})

it('says what a planned integration will bring when it ships', async () => {
  renderIntegrations()
  fireEvent.click(
    await screen.findByRole('link', { name: 'Open Microsoft Outlook' }),
  )
  expect(
    await screen.findByText(
      'Coming with Microsoft Outlook. These abilities switch on when it ships.',
    ),
  ).toBeTruthy()
})

it('shows the category, what it works with and the data it sends out', async () => {
  renderIntegrations()
  fireEvent.click(await screen.findByRole('link', { name: 'Open Slack' }))
  expect(await screen.findByText('Team chat')).toBeTruthy()
  expect(screen.getByText('Works with')).toBeTruthy()
  expect(screen.getByText('Research')).toBeTruthy()
  expect(screen.getByText('Leaves Obiter')).toBeTruthy()
  expect(screen.getByText('Message text and channel names')).toBeTruthy()
})

it('returns to the directory from the detail page', async () => {
  renderIntegrations()
  fireEvent.click(await screen.findByRole('link', { name: 'Open Slack' }))
  expect(
    await screen.findByRole('heading', { name: 'Slack', level: 2 }),
  ).toBeTruthy()
  fireEvent.click(screen.getByRole('link', { name: 'All integrations' }))
  expect(
    await screen.findByRole('group', { name: 'Filter integrations' }),
  ).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Slack', level: 4 })).toBeTruthy()
})

it('shows a planned integration with read-only access copy for members', async () => {
  renderIntegrations(MEMBER_ME)
  fireEvent.click(await screen.findByRole('link', { name: 'Open Slack' }))
  expect(
    await screen.findByRole('heading', { name: 'Slack', level: 2 }),
  ).toBeTruthy()
  expect(screen.getByText('Planned. Not available yet.')).toBeTruthy()
  expect(
    screen.getByText('Only an owner or admin can change this.'),
  ).toBeTruthy()
})

it('opens Discord as available and saves bot configuration for owners', async () => {
  const savedBodies: Array<Record<string, unknown>> = []
  globalThis.fetch = Object.assign(
    async (_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      if (init?.method === 'PUT') {
        savedBodies.push(
          JSON.parse(String(init.body)) as Record<string, unknown>,
        )
        return new Response(
          JSON.stringify({
            integration: {
              enabled: true,
              botName: 'Goff',
              primaryCommand: 'goff',
              applicationId: '123456789012345678',
              hasBotToken: true,
              teamGuildIds: ['987654321098765432'],
              studentGuildIds: [],
              allowDirectMessages: false,
              autoCreateThread: true,
              activityEnabled: true,
              activityFallbackUrl: 'https://app.useobiter.com/maps',
              botUsername: 'Goff',
              updatedAt: '2026-12-11T00:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      }
      return new Response(
        JSON.stringify({
          error: {
            code: 'not_found',
            message: 'Not found',
            requestId: 'req_1',
          },
        }),
        { status: 404 },
      )
    },
    { preconnect: () => {} },
  )

  renderIntegrations()
  fireEvent.click(await screen.findByRole('link', { name: 'Connect Discord' }))

  expect(
    await screen.findByRole('heading', { name: 'Bot setup', level: 3 }),
  ).toBeTruthy()

  fireEvent.change(screen.getByLabelText('Bot display name'), {
    target: { value: 'Goff' },
  })
  fireEvent.change(screen.getByLabelText('Primary slash command'), {
    target: { value: 'goff' },
  })
  fireEvent.change(screen.getByLabelText('Discord Application ID'), {
    target: { value: '123456789012345678' },
  })
  fireEvent.change(screen.getByLabelText('Discord Bot Token'), {
    target: { value: 'discord-bot-secret-token' },
  })
  fireEvent.change(screen.getByLabelText('Team server IDs'), {
    target: { value: '987654321098765432' },
  })
  fireEvent.change(
    screen.getByLabelText('Browser fallback URL for ontology maps'),
    { target: { value: 'https://app.useobiter.com/maps' } },
  )
  fireEvent.click(screen.getByRole('switch', { name: 'Enable Discord bot' }))
  fireEvent.click(
    screen.getByRole('switch', {
      name: 'Launch ontology maps as a Discord Activity',
    }),
  )

  expect(
    screen.getByRole('link', { name: 'Invite bot to server' }),
  ).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Save settings' }))
  expect(await screen.findByText('Discord settings saved.')).toBeTruthy()
  expect(savedBodies[0]?.botName).toBe('Goff')
  expect(savedBodies[0]?.activityEnabled).toBe(true)
})
