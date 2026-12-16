import {
  AcceptInviteRouteView,
  AccessSetupRouteView,
  ForgotPasswordRouteView,
  ResetPasswordRouteView,
  SignInRouteView,
  SignUpRedirectView,
  prefetchInviteAcceptData,
} from '@obiter/app-shell'
import { createRoute, redirect } from '@tanstack/react-router'
import { useEffect } from 'react'
import { warmRouteChunks } from './lazy-views'
import { rootRoute } from './root-route'

const accessSetupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'request-access/setup',
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === 'string' ? search.token : '',
  }),
  component: AccessSetupRouteView,
})

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'sign-in',
  component: DesktopSignInRoute,
})

function DesktopSignInRoute() {
  useEffect(warmRouteChunks, [])
  return <SignInRouteView platform="desktop" />
}

const signUpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'sign-up',
  component: DesktopSignUpRoute,
})

function DesktopSignUpRoute() {
  return <SignUpRedirectView platform="desktop" />
}

const requestAccessRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'request-access',
  beforeLoad: () => {
    throw redirect({ to: '/sign-in', replace: true })
  },
})

const requestAccessConfirmRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'request-access/confirm',
  beforeLoad: () => {
    throw redirect({ to: '/sign-in', replace: true })
  },
})

interface AcceptInviteSearch {
  token: string
}

const acceptInviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'invites/accept',
  validateSearch: (search: Record<string, unknown>): AcceptInviteSearch => ({
    token: typeof search.token === 'string' ? search.token : '',
  }),
  loader: async ({ context, location }) => {
    const token =
      new URLSearchParams(location.searchStr.replace(/^\?/u, '')).get(
        'token',
      ) ?? ''
    await prefetchInviteAcceptData(context.queryClient, token)
  },
  component: DesktopAcceptInviteRoute,
})

function DesktopAcceptInviteRoute() {
  return <AcceptInviteRouteView platform="desktop" />
}

const forgotPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'forgot-password',
  component: DesktopForgotPasswordRoute,
})

function DesktopForgotPasswordRoute() {
  return <ForgotPasswordRouteView />
}

const resetPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'reset-password',
  component: DesktopResetPasswordRoute,
})

function DesktopResetPasswordRoute() {
  return <ResetPasswordRouteView />
}

export const authRoutes = [
  accessSetupRoute,
  signInRoute,
  signUpRoute,
  requestAccessRoute,
  requestAccessConfirmRoute,
  acceptInviteRoute,
  forgotPasswordRoute,
  resetPasswordRoute,
] as const
