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
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }))

const apiModule = { ...(await import('../api')) }
mock.module('../api', () => ({ ...apiModule, apiFetch: api.apiFetch }))

const { RequestAccessRouteView } = await import('./request-access')

function renderRequestAccess(botCheckSiteKey?: string) {
  const rootRoute = createRootRoute()
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => (
      <RequestAccessRouteView botCheckSiteKey={botCheckSiteKey} />
    ),
  })
  const signInRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/sign-in',
    component: () => <p>Sign in page</p>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, signInRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

async function fillRequest(
  overrides: { email?: string; attestations?: boolean } = {},
) {
  fireEvent.change(await screen.findByRole('textbox', { name: 'Name' }), {
    target: { value: 'Alex Morgan' },
  })
  fireEvent.change(
    screen.getByRole('textbox', { name: 'Work or university email' }),
    {
      target: {
        value: overrides.email ?? 'alex.morgan@harringtonvale.example',
      },
    },
  )
  fireEvent.click(screen.getByRole('radio', { name: /Legal professional/ }))
  fireEvent.click(screen.getByRole('combobox', { name: 'Jurisdiction' }))
  fireEvent.click(
    await screen.findByRole('option', { name: 'England and Wales' }),
  )
  fireEvent.change(screen.getByRole('textbox', { name: 'Organisation name' }), {
    target: { value: 'Harrington Vale LLP' },
  })
  if (overrides.attestations === false) return
  fireEvent.click(
    screen.getByRole('checkbox', { name: /I accept the terms of service/i }),
  )
  fireEvent.click(
    screen.getByRole('checkbox', { name: /I have read the privacy policy/i }),
  )
  fireEvent.click(
    screen.getByRole('checkbox', { name: /details I have given are true/i }),
  )
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Request access' }))
}

beforeEach(() => {
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
  delete window.turnstile
})

type FakeTurnstileOptions = {
  sitekey: string
  action?: string
  callback?: (token: string) => void
  'error-callback'?: () => void
  'expired-callback'?: () => void
}

function installFakeTurnstile() {
  const widget: { options?: FakeTurnstileOptions } = {}
  const fake = {
    render: vi.fn((_element: HTMLElement, options: FakeTurnstileOptions) => {
      widget.options = options
      return 'widget-1'
    }),
    reset: vi.fn(),
    remove: vi.fn(),
  }
  window.turnstile = fake
  return { fake, widget }
}

describe('access request form', () => {
  it('sends the access request in the shape the API validates', async () => {
    api.apiFetch.mockResolvedValueOnce({ status: 'confirmation_sent' })
    renderRequestAccess()
    await fillRequest()
    submit()

    await waitFor(() => {
      expect(api.apiFetch).toHaveBeenCalledWith('/api/access-requests', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Alex Morgan',
          email: 'alex.morgan@harringtonvale.example',
          category: 'legal_professional',
          country: 'england_and_wales',
          organisationName: 'Harrington Vale LLP',
          setUpOrganisation: false,
          acceptedTerms: true,
          acceptedPrivacyNotice: true,
          detailsAreTrue: true,
        }),
      })
    })
  })

  describe('with the bot check', () => {
    it('waits for the check, then sends its token', async () => {
      const { fake, widget } = installFakeTurnstile()
      api.apiFetch.mockResolvedValueOnce({ status: 'confirmation_sent' })
      renderRequestAccess('site-key')
      await fillRequest()

      await waitFor(() => expect(fake.render).toHaveBeenCalledTimes(1))
      expect(widget.options).toMatchObject({
        sitekey: 'site-key',
        action: 'request-access',
      })
      const waiting = screen.getByRole('button', {
        name: 'Checking your browser…',
      })
      expect(waiting.hasAttribute('disabled')).toBe(true)

      act(() => widget.options?.callback?.('token-123'))
      submit()

      await waitFor(() => expect(api.apiFetch).toHaveBeenCalledTimes(1))
      const body = JSON.parse(String(api.apiFetch.mock.calls[0]?.[1]?.body))
      expect(body.botCheckToken).toBe('token-123')
    })
  })
})
