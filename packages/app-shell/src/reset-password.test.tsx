import '@obiter/test-dom'
import { afterEach, describe, expect, it, beforeEach, mock } from 'bun:test'
import { vi } from '../../../scripts/test/vitest-compat'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { ResetPasswordRouteView } from './views/reset-password'

const mocks = vi.hoisted(() => ({
  resetPassword: vi.fn(),
}))

const authModuleKeys = Object.fromEntries(
  Object.keys(await import('./auth')).map((key) => [key, undefined]),
)
mock.module('./auth', () =>
  Object.assign(
    { ...authModuleKeys },
    (() => ({
      useAuth: () => ({ resetPassword: mocks.resetPassword }),
    }))(),
  ),
)

function buildRouter(token?: string) {
  const rootRoute = createRootRoute()
  const resetRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/reset-password',
    validateSearch: () => ({}),
    component: () => <ResetPasswordRouteView />,
    loader: () => ({}),
  })
  const search = token ? `?token=${token}` : ''
  return createRouter({
    routeTree: rootRoute.addChildren([resetRoute]),
    history: createMemoryHistory({
      initialEntries: [`/reset-password${search}`],
    }),
  })
}

function renderReset(token?: string) {
  return render(<RouterProvider router={buildRouter(token)} />)
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
})

describe('ResetPasswordRouteView — client validation and in-flight guard', () => {
  it('does not call resetPassword twice on a rapid double-submit', async () => {
    let resolveFirst: (value: { ok: true }) => void = () => {}
    mocks.resetPassword.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFirst = resolve
        }),
    )

    renderReset('tok_valid')

    const pw = await screen.findByLabelText('New password')
    const cf = screen.getByLabelText('Confirm new password')
    fireEvent.change(pw, { target: { value: 'newpassword123' } })
    fireEvent.change(cf, { target: { value: 'newpassword123' } })
    const form = cf.closest('form')!
    fireEvent.submit(form)
    fireEvent.submit(form)

    await waitFor(() => expect(mocks.resetPassword).toHaveBeenCalledTimes(1))
    resolveFirst({ ok: true })

    await waitFor(() => expect(mocks.resetPassword).toHaveBeenCalledTimes(1))
  })
})
