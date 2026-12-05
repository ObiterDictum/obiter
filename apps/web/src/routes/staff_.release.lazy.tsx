import { createLazyFileRoute } from '@tanstack/react-router'
import { StaffReleaseRouteView } from '@obiter/app-shell/views/staff-release'

export const Route = createLazyFileRoute('/staff_/release')({
  component: StaffReleaseRouteView,
})
