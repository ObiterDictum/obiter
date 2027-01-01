import '@obiter/test-dom'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const api = vi.hoisted(() => ({ apiFetch: vi.fn(), signUpWithEmail: vi.fn() }))

const apiModule = { ...(await import('../api')) }
mock.module('../api', () => ({ ...apiModule, apiFetch: api.apiFetch }))

const authModule = { ...(await import('../auth')) }
mock.module('../auth', () => ({
  ...authModule,
  useAuth: () => ({ signUpWithEmail: api.signUpWithEmail }),
}))

const { RequestAccessConfirmRouteView } =
  await import('./request-access-confirm')

function renderConfirm(entry: string) {
  const rootRoute = createRootRoute()
  const confirmRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/request-access/confirm',
    component: RequestAccessConfirmRouteView,
  })
  const requestAccessRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/request-access',
    component: () => <p>Request access page</p>,
  })
  const signInRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/sign-in',
    component: () => <p>Sign in page</p>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      confirmRoute,
      requestAccessRoute,
      signInRoute,
    ]),
    history: createMemoryHistory({ initialEntries: [entry] }),
  })
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

function continueAccountSetup(input: {
  name: string
  email: string
  password: string
  confirm: string
}) {
  fireEvent.change(screen.getByLabelText('Name'), {
    target: { value: input.name },
  })
  fireEvent.change(screen.getByLabelText('Email you confirmed'), {
    target: { value: input.email },
  })
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: input.password },
  })
  fireEvent.change(screen.getByLabelText('Confirm password'), {
    target: { value: input.confirm },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
})

describe('access request confirmation', () => {
  it('sends the token to the confirm endpoint from the link', async () => {
    api.apiFetch.mockResolvedValueOnce({ status: 'verified', next: 'sign_in' })
    renderConfirm('/request-access/confirm?token=abc123')

    await screen.findByRole('heading', { name: "You're verified" })
    expect(api.apiFetch).toHaveBeenCalledWith('/api/access-requests/confirm', {
      method: 'POST',
      body: JSON.stringify({ token: 'abc123' }),
    })
  })

  it('lets a verified applicant with no account set a password, then asks them to confirm their email', async () => {
    api.apiFetch.mockResolvedValueOnce({
      status: 'verified',
      next: 'account_setup',
    })
    api.signUpWithEmail.mockResolvedValueOnce({
      ok: true,
      verificationRequired: true,
    })
    renderConfirm('/request-access/confirm?token=abc123')

    await screen.findByRole('heading', { name: "You're verified" })
    continueAccountSetup({
      name: 'Tess Tester',
      email: 'tess@ox.ac.uk',
      password: 'correct-horse-battery',
      confirm: 'correct-horse-battery',
    })

    expect(api.signUpWithEmail).not.toHaveBeenCalled()
    fireEvent.click(
      screen.getByRole('button', { name: 'Continue as an individual' }),
    )
    await screen.findByRole('heading', { name: 'Check your inbox' })
    expect(api.signUpWithEmail).toHaveBeenCalledWith({
      name: 'Tess Tester',
      email: 'tess@ox.ac.uk',
      password: 'correct-horse-battery',
      pendingOrganisationName: undefined,
      callbackURL: `${window.location.origin}/`,
    })
    expect(screen.getByText(/tess@ox\.ac\.uk/)).toBeTruthy()
  })
})
