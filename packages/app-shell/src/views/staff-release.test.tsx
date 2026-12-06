import '@obiter/test-dom'
import { verifyTotp } from '../auth-test-support'
import { afterEach, beforeEach, expect, it, mock, spyOn } from 'bun:test'
import { Suspense } from 'react'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { ToastProvider, Toaster } from '@obiter/ui'
import { StaffStepUpProvider } from '../staff-step-up'
import { StaffReleaseRouteView } from './staff-release'

const staging = 'a'.repeat(40)
const production = 'b'.repeat(40)

function status(overrides: Record<string, unknown> = {}) {
  return {
    staging: { commit: staging, healthy: true },
    production: { commit: production },
    main: production,
    dev: staging,
    changes: [{ commit: staging, subject: 'Synthetic change ready to ship' }],
    ready: true,
    reasons: [],
    promotions: [],
    ...overrides,
  }
}

interface ReleaseLog {
  posts: unknown[]
  failFirstPromote?: boolean
}

function json(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: { 'content-type': 'application/json' },
  })
}

function stepUpRequired() {
  return json(
    {
      error: {
        code: 'release_step_up_required',
        message: 'Fresh two-factor verification is required.',
        requestId: 'req_test',
      },
    },
    { status: 403 },
  )
}

function renderRelease(
  releaseResponse: () => Response,
  log: ReleaseLog = { posts: [] },
) {
  spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (
        input: Parameters<typeof fetch>[0],
        init?: Parameters<typeof fetch>[1],
      ) => {
        const path = String(input)
        if (path.endsWith('/api/staff/release/promote')) {
          log.posts.push(JSON.parse(String(init?.body)))
          if (log.failFirstPromote && log.posts.length === 1) {
            return stepUpRequired()
          }
          return json(
            {
              id: '20261205T120000Z-a1b2c3',
              commit: staging,
              requestedBy: 'staff@synthetic.test',
              state: 'releasing',
              startedAt: '2026-12-05T12:00:00Z',
            },
            { status: 202 },
          )
        }
        if (path.includes('/api/staff/release/promotions/')) {
          return json({
            id: '20261205T120000Z-a1b2c3',
            commit: staging,
            requestedBy: 'staff@synthetic.test',
            state: 'done',
            startedAt: '2026-12-05T12:00:00Z',
            log: '12:00:01 Synthetic deploy log line\n',
          })
        }
        return releaseResponse()
      },
      { preconnect: fetch.preconnect },
    ),
  )
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(['current-user'], {
    isStaff: true,
    twoFactorEnabled: true,
    user: {
      id: 'synthetic',
      name: 'Synthetic releaser',
      email: 'staff@synthetic.test',
      role: 'member',
    },
    organisation: null,
  })
  const rootRoute = createRootRoute()
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      createRoute({
        getParentRoute: () => rootRoute,
        path: '/staff/release',
        component: StaffReleaseRouteView,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/staff/release'] }),
  })
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <StaffStepUpProvider>
          <Toaster />
          <Suspense fallback={<p>Loading…</p>}>
            <RouterProvider router={router} />
          </Suspense>
        </StaffStepUpProvider>
      </ToastProvider>
    </QueryClientProvider>,
  )
  return log
}

beforeEach(() => {
  spyOn(window, 'scrollTo').mockImplementation(() => undefined)
})

afterEach(() => {
  cleanup()
  mock.restore()
  verifyTotp.mockReset()
})

it('shows what would ship and enables promotion when staging is ready', async () => {
  renderRelease(() => json(status()))
  expect(await screen.findByText('Ready to promote')).toBeTruthy()
  expect(screen.getAllByText('aaaaaaaa').length).toBeGreaterThan(0)
  expect(screen.getByText('bbbbbbbb')).toBeTruthy()
  expect(screen.getByText('Synthetic change ready to ship')).toBeTruthy()
  const promote = screen.getByRole('button', { name: 'Promote to production' })
  expect(promote.hasAttribute('disabled')).toBe(false)
})

it('explains why staging cannot be promoted', async () => {
  renderRelease(() =>
    json(
      status({
        ready: false,
        reasons: ['Staging is not healthy.'],
        staging: { commit: staging, healthy: false },
      }),
    ),
  )
  expect(await screen.findByText('Not ready')).toBeTruthy()
  expect(screen.getByText('Staging is not healthy.')).toBeTruthy()
  const promote = screen.getByRole('button', { name: 'Promote to production' })
  expect(promote.hasAttribute('disabled')).toBe(true)
})

it('is not found where release is not available', async () => {
  renderRelease(() =>
    json(
      { error: { code: 'not_found', message: 'Not found', requestId: 'r' } },
      { status: 404 },
    ),
  )
  await waitFor(() =>
    expect(screen.queryByText('Promote to production')).toBeNull(),
  )
  expect(screen.queryByText('Ready to promote')).toBeNull()
})

it('prompts after the step-up error, then verifies and retries the promotion', async () => {
  verifyTotp.mockResolvedValueOnce({ error: null, data: { token: 'tok' } })
  const log = renderRelease(() => json(status()), {
    posts: [],
    failFirstPromote: true,
  })
  fireEvent.click(
    await screen.findByRole('button', { name: 'Promote to production' }),
  )
  expect(screen.queryByLabelText('Authenticator code')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Promote' }))
  const stepUp = await screen.findByRole('dialog', {
    name: 'Confirm staff action',
  })
  expect(log.posts).toEqual([{ commit: staging }])
  expect(verifyTotp).not.toHaveBeenCalled()
  fireEvent.change(within(stepUp).getByLabelText('Authenticator code'), {
    target: { value: '123456' },
  })
  await act(async () => {
    fireEvent.click(
      within(stepUp).getByRole('button', { name: 'Verify and retry' }),
    )
  })
  await waitFor(() =>
    expect(log.posts).toEqual([{ commit: staging }, { commit: staging }]),
  )
  expect(verifyTotp).toHaveBeenCalledWith({ code: '123456' })
  expect(await screen.findByText(/Synthetic deploy log line/)).toBeTruthy()
})
