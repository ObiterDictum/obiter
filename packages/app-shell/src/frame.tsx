import { useClosedDraftSession } from './document-draft-session'
import { AgentPanelContext, type AgentPanelPrompt } from './agent-panel-toggle'
import { useQuery } from '@tanstack/react-query'
import { Navigate, useNavigate, useRouterState } from '@tanstack/react-router'
import type { AppPlatform } from '@obiter/contracts'
import { Skeleton, ToastProvider, Toaster, cn } from '@obiter/ui'
import {
  Suspense,
  lazy,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useAuth } from './auth'
import { CommandPaletteProvider } from './command-palette'
import {
  RightSlotPortalProvider,
  type DocumentPanelTab,
} from './right-slot-portal'
import { currentUserQueryOptions } from './current-user'
import { isModuleEnabled, isNavModuleEnabled } from './entitlements'
import { ShellBootLoading, ShellOfflineBanner } from './shell-states'
import type { ShellSection } from './navigation'
import { Sidebar } from './sidebar'
import { SidebarRail } from './sidebar-rail'
import { TitleBar } from './title-bar'
import { PagePanelProvider } from './page-panel'
import type { RightSlotTabId } from './right-slot'
import { ShellContentsProvider } from './shell-contents'
import { MatterPreviewProvider } from './matter-preview'
import {
  contentsPanelName,
  documentIdFromPath,
  matterIdFromPath,
  resolveSection,
} from './navigation'
import {
  SHELL_STORAGE_KEY,
  useStoredFlag,
  useStoredText,
} from './shell-preferences'
import { useShellLayout } from './shell-layout'
import { useShellShortcuts } from './shell-shortcuts'
import { useMediaQuery } from './use-media-query'

const ContentsPanelLazy = lazy(() =>
  import('./contents-panel').then((module) => ({
    default: module.ContentsPanel,
  })),
)

const RightSlotLazy = lazy(() =>
  import('./right-slot').then((module) => ({ default: module.RightSlot })),
)

const MatterTabsPaneLazy = lazy(() =>
  import('./matter-split').then((module) => ({
    default: module.MatterTabsPane,
  })),
)

const NARROW_QUERY = '(max-width: 1023px)'
const BOTTOM_BAR_QUERY = '(max-width: 767px)'

export function AppShellLayout({
  children,
  platform,
  loadedBuild = null,
}: {
  children: ReactNode
  platform: AppPlatform
  loadedBuild?: string | null
}) {
  const { session, isPending } = useAuth()
  const closed = useClosedDraftSession(session?.session?.id)
  const { data: cachedMe } = useQuery({
    ...currentUserQueryOptions(),
    enabled: false,
  })
  const currentPath = useRouterState({
    select: (state) => state.location.pathname,
  })
  const isAuthRoute =
    currentPath === '/sign-in' ||
    currentPath === '/sign-up' ||
    currentPath.startsWith('/request-access') ||
    currentPath === '/forgot-password' ||
    currentPath === '/reset-password' ||
    currentPath === '/invites/accept'
  const currentHref = useRouterState({
    select: (state) => state.location.href,
  })

  let body: ReactNode

  if (isAuthRoute) {
    body = children
  } else if (isPending && !cachedMe) {
    body = <ShellBootLoading />
  } else if (closed || (!session && !(isPending && cachedMe))) {
    body = (
      <Navigate
        to="/sign-in"
        search={currentPath === '/' ? {} : { redirect: currentHref }}
      />
    )
  } else {
    body = (
      <ShellContentsProvider key={session?.session?.id}>
        <ShellFrame platform={platform} loadedBuild={loadedBuild}>
          {children}
        </ShellFrame>
      </ShellContentsProvider>
    )
  }

  return (
    <ToastProvider>
      {body}
      <Toaster />
    </ToastProvider>
  )
}

export function ShellFrame({
  children,
  platform,
  loadedBuild = null,
}: {
  children: ReactNode
  platform: AppPlatform
  loadedBuild?: string | null
}) {
  const { data: me } = useQuery(currentUserQueryOptions())
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const section = resolveSection(pathname)
  const matterId = matterIdFromPath(pathname)
  const narrow = useMediaQuery(NARROW_QUERY)
  const bottomBar = useMediaQuery(BOTTOM_BAR_QUERY)
  const navigate = useNavigate()
  const panelToggleRef = useRef<HTMLButtonElement>(null)
  const [sidebarCollapsed, setSidebarCollapsed] = useStoredFlag(
    SHELL_STORAGE_KEY.sidebarCollapsed,
  )
  const [contentsHidden, setContentsHidden] = useStoredFlag(
    SHELL_STORAGE_KEY.contentsHidden,
  )
  const [rightSlotOpen, setRightSlotOpen] = useStoredFlag(
    SHELL_STORAGE_KEY.rightSlotOpen,
  )
  const [rightSlotTab, setRightSlotTab] = useStoredText(
    SHELL_STORAGE_KEY.rightSlotTab,
    'agent',
  )
  const [contentsOpen, setContentsOpen] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [pendingPrompt, setPendingPrompt] = useState<AgentPanelPrompt | null>(
    null,
  )
  const promptCounter = useRef(0)
  const layout = useShellLayout()
  const chrome = layout === 'tabs' && bottomBar ? 'sidebar' : layout

  const rail = bottomBar || sidebarCollapsed
  const panelName = contentsPanelName(section, pathname)
  const contentsVisible =
    panelName !== null &&
    !focusMode &&
    (narrow ? contentsOpen : !contentsHidden)
  const contentsExpanded = narrow ? contentsOpen : !contentsHidden

  function toggleSidebar() {
    setSidebarCollapsed(!sidebarCollapsed)
  }

  function toggleContents() {
    if (!narrow) {
      setContentsHidden(!contentsHidden)
      return
    }
    if (contentsOpen) {
      closeContentsOverlay()
      return
    }
    setContentsOpen(true)
  }

  function closeContentsOverlay() {
    setContentsOpen(false)
    requestAnimationFrame(() => panelToggleRef.current?.focus())
  }

  function leaveFocusMode() {
    setFocusMode(false)
    requestAnimationFrame(() => panelToggleRef.current?.focus())
  }

  function toggleRightSlot() {
    if (!isModuleEnabled(me, 'agent')) return
    if (!matterId) {
      void navigate({ to: '/agent' })
      return
    }
    setRightSlotTab('agent')
    setFocusMode(false)
    setRightSlotOpen(!rightSlotOpen)
  }

  function openWithPrompt(prompt: string) {
    if (!isModuleEnabled(me, 'agent')) return
    promptCounter.current += 1
    setPendingPrompt({ id: promptCounter.current, text: prompt })
    if (!matterId) {
      void navigate({ to: '/agent' })
      return
    }
    setRightSlotTab('agent')
    setFocusMode(false)
    setRightSlotOpen(true)
  }

  function consumePendingPrompt(id: number) {
    setPendingPrompt((current) => (current?.id === id ? null : current))
  }

  function showRightSlotTab(tab: DocumentPanelTab | null) {
    if (tab === null) {
      setRightSlotOpen(false)
      return
    }
    setRightSlotTab(tab)
    setRightSlotOpen(true)
    setFocusMode(false)
  }

  const toggleNav = chrome === 'sidebar' ? toggleSidebar : toggleContents

  useShellShortcuts({
    'toggle-nav': toggleNav,
    'toggle-right-slot': toggleRightSlot,
    'focus-mode': () => setFocusMode(!focusMode),
    'go-home': () => void navigate({ to: '/' }),
    'go-matters': () => {
      if (isNavModuleEnabled(me, 'matters')) void navigate({ to: '/matters' })
    },
    'go-verify': () => {
      if (isNavModuleEnabled(me, 'verify')) void navigate({ to: '/verify' })
    },
    'go-redact': () => {
      if (isNavModuleEnabled(me, 'redact')) void navigate({ to: '/redact' })
    },
    'go-playbooks': () => {
      if (isNavModuleEnabled(me, 'playbooks'))
        void navigate({ to: '/playbooks' })
    },
    'go-agent': () => {
      if (isNavModuleEnabled(me, 'agent')) void navigate({ to: '/agent' })
    },
    'go-search': () => {
      if (isNavModuleEnabled(me, 'search')) void navigate({ to: '/search' })
    },
    'go-map': () => {
      if (isNavModuleEnabled(me, 'map')) void navigate({ to: '/map' })
    },
  })

  useEffect(() => {
    if (!focusMode && !contentsOpen) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (focusMode) {
        leaveFocusMode()
        return
      }
      closeContentsOverlay()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [focusMode, contentsOpen])

  const pagePanel =
    panelName && !focusMode
      ? {
          name: panelName,
          expanded: contentsExpanded,
          controls: 'app-shell-contents',
          toggle: toggleContents,
          buttonRef: panelToggleRef,
        }
      : null

  return (
    <CommandPaletteProvider
      onToggleNav={toggleNav}
      onToggleRightSlot={toggleRightSlot}
      onToggleFocusMode={() => setFocusMode(!focusMode)}
    >
      <PagePanelProvider panel={pagePanel}>
        <RightSlotPortalProvider onShow={showRightSlotTab}>
          <div className="flex h-dvh bg-canvas text-ink max-md:flex-col-reverse">
            {focusMode || chrome !== 'sidebar' ? null : rail ? (
              <SidebarRail
                platform={platform}
                me={me}
                onExpand={toggleSidebar}
              />
            ) : (
              <Sidebar
                orgName={me?.organisation?.name}
                platform={platform}
                me={me}
                onCollapse={toggleSidebar}
              />
            )}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <TitleBar
                loadedBuild={loadedBuild}
                platform={platform}
                focusMode={focusMode}
                onExitFocusMode={leaveFocusMode}
                showSearch={chrome !== 'sidebar' || rail || focusMode}
                chrome={chrome}
              />
              <AgentPanelContext.Provider
                value={{
                  open: rightSlotOpen && !focusMode,
                  toggle: toggleRightSlot,
                  openWithPrompt,
                  pendingPrompt,
                  consumePendingPrompt,
                }}
              >
                <div className="relative flex min-h-0 flex-1 flex-col-reverse gap-2 pr-2 pb-2 max-md:pb-0 max-md:pl-2 md:flex-row">
                  <div
                    id="app-shell-pane"
                    className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-xl border border-line bg-raised"
                  >
                    <MatterPreviewProvider>
                      <ShellPane
                        section={section}
                        pathname={pathname}
                        narrow={narrow}
                        contentsVisible={contentsVisible}
                        matterTabs={matterId !== null && me !== undefined}
                        matterId={matterId}
                        userId={me?.user.id ?? ''}
                        platform={platform}
                        compact={bottomBar}
                        onCloseContents={closeContentsOverlay}
                      >
                        {children}
                      </ShellPane>
                    </MatterPreviewProvider>
                  </div>
                  {matterId && rightSlotOpen && !focusMode ? (
                    <div id="app-shell-right-slot" className="contents">
                      <Suspense fallback={null}>
                        <RightSlotLazy
                          pathname={pathname}
                          tab={normaliseTab(rightSlotTab)}
                          onTabChange={setRightSlotTab}
                        />
                      </Suspense>
                    </div>
                  ) : null}
                </div>
              </AgentPanelContext.Provider>
            </div>
          </div>
        </RightSlotPortalProvider>
      </PagePanelProvider>
    </CommandPaletteProvider>
  )
}

function ShellPane({
  section,
  pathname,
  narrow,
  contentsVisible,
  matterTabs,
  matterId,
  userId,
  platform,
  compact,
  onCloseContents,
  children,
}: {
  section: ShellSection
  pathname: string
  narrow: boolean
  contentsVisible: boolean
  matterTabs?: boolean
  matterId: string | null
  userId: string
  platform: AppPlatform
  compact: boolean
  onCloseContents: () => void
  children: ReactNode
}) {
  return (
    <>
      {contentsVisible && narrow ? (
        <ContentsScrim onClose={onCloseContents} />
      ) : null}
      {contentsVisible ? (
        <Suspense
          fallback={
            <div
              role="status"
              className={cn(
                'shrink-0 border-r border-line bg-surface p-3',
                narrow
                  ? 'absolute inset-y-0 left-0 z-30 w-[260px]'
                  : 'w-[250px]',
              )}
            >
              <span className="sr-only">
                Loading {contentsPanelName(section, pathname) ?? 'contents'}…
              </span>
              <Skeleton className="h-3.5 w-32" />
            </div>
          }
        >
          <ContentsPanelLazy
            section={section}
            pathname={pathname}
            overlay={narrow}
            onDismiss={onCloseContents}
          />
        </Suspense>
      ) : null}
      <main
        className={cn(
          'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden',
          documentIdFromPath(pathname) ? null : '@container',
        )}
      >
        <ShellOfflineBanner />
        {matterTabs && matterId ? (
          <Suspense fallback={null}>
            <MatterTabsPaneLazy
              matterId={matterId}
              userId={userId}
              platform={platform}
              compact={compact}
            >
              {children}
            </MatterTabsPaneLazy>
          </Suspense>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        )}
      </main>
    </>
  )
}

function normaliseTab(tab: string): RightSlotTabId {
  return tab === 'comments' || tab === 'checks' || tab === 'history'
    ? tab
    : 'agent'
}

function ContentsScrim({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      aria-label="Close contents"
      onClick={onClose}
      className="absolute inset-0 z-20 bg-overlay"
    />
  )
}
