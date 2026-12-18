import { useCallback, useEffect, useMemo, useState } from 'react'
import { Button } from '@obiter/ui'
import {
  fetchWordAddinMatters,
  fetchWordAddinSession,
  switchWordAddinWorkspace,
  WordAddinApiError,
  type WordAddinMatter,
  type WordAddinSession,
} from './api/client'
import {
  createOfficeWordAdapter,
  type WordHostAdapter,
} from './office/word-adapter'
import { WorkspaceHeader } from './components/workspace-header'
import { AgentTab } from './components/agent-tab'
import { TrackedChangesTab } from './components/tracked-changes-tab'
import {
  MatterArtefactsTab,
  RedactTab,
  VerifyTab,
} from './components/verify-redact-matter-tabs'

type AddinTab = 'agent' | 'changes' | 'verify' | 'redact' | 'matter'

const TABS: readonly { id: AddinTab; label: string }[] = [
  { id: 'agent', label: 'Agent' },
  { id: 'changes', label: 'Changes' },
  { id: 'verify', label: 'Verify' },
  { id: 'redact', label: 'Redact' },
  { id: 'matter', label: 'Matter' },
]

type SessionState =
  | { status: 'loading' }
  | { status: 'unauthenticated' }
  | { status: 'error'; message: string }
  | { status: 'ready'; session: WordAddinSession; matters: WordAddinMatter[] }

export function App({ adapter }: { adapter?: WordHostAdapter }) {
  const word = useMemo(() => adapter ?? createOfficeWordAdapter(), [adapter])
  const [state, setState] = useState<SessionState>({ status: 'loading' })
  const [activeMatterId, setActiveMatterId] = useState('')
  const [activeTab, setActiveTab] = useState<AddinTab>('agent')
  const [switchingWorkspace, setSwitchingWorkspace] = useState(false)
  const [changesRefresh, setChangesRefresh] = useState(0)

  const loadWorkspace = useCallback(async () => {
    setState({ status: 'loading' })
    try {
      const session = await fetchWordAddinSession()
      const matters = await fetchWordAddinMatters()
      setActiveMatterId((current) =>
        matters.some((matter) => matter.id === current)
          ? current
          : (matters[0]?.id ?? ''),
      )
      setState({ status: 'ready', session, matters })
    } catch (error) {
      if (error instanceof WordAddinApiError && error.status === 401) {
        setState({ status: 'unauthenticated' })
        return
      }
      setState({
        status: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Could not load Obiter session.',
      })
    }
  }, [])

  useEffect(() => {
    void loadWorkspace()
  }, [loadWorkspace])

  async function handleSwitchWorkspace(organisationId: string) {
    if (!organisationId) return
    setSwitchingWorkspace(true)
    try {
      await switchWordAddinWorkspace(organisationId)
      await loadWorkspace()
    } finally {
      setSwitchingWorkspace(false)
    }
  }

  if (state.status === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center p-6 text-meta text-subtle">
        Connecting to Obiter…
      </main>
    )
  }

  if (state.status === 'unauthenticated') {
    return (
      <main className="flex min-h-screen flex-col items-start justify-center gap-3 p-6">
        <h1 className="text-section text-ink">Sign in to Obiter</h1>
        <p className="text-meta text-muted">
          Sign in to your Obiter account in this browser session to use Agent,
          Verify, Redact, and Matter artefacts inside Microsoft Word.
        </p>
        <Button
          size="sm"
          variant="primary"
          onClick={() => void loadWorkspace()}
        >
          Check session again
        </Button>
      </main>
    )
  }

  if (state.status === 'error') {
    return (
      <main className="flex min-h-screen flex-col items-start justify-center gap-3 p-6">
        <h1 className="text-section text-ink">Unable to connect</h1>
        <p role="alert" className="text-meta text-danger">
          {state.message}
        </p>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void loadWorkspace()}
        >
          Retry
        </Button>
      </main>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <WorkspaceHeader
        session={state.session}
        matters={state.matters}
        activeMatterId={activeMatterId}
        switchingWorkspace={switchingWorkspace}
        onSwitchWorkspace={(orgId) => void handleSwitchWorkspace(orgId)}
        onSelectMatter={setActiveMatterId}
      />

      <nav
        aria-label="Obiter Word sections"
        className="flex items-center gap-1 border-b border-hairline bg-surface px-3 py-2"
      >
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={
              activeTab === tab.id
                ? 'rounded-md bg-brand px-2.5 py-1 text-caption font-medium text-white'
                : 'rounded-md px-2.5 py-1 text-caption text-subtle hover:text-ink'
            }
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <main className="flex-1 p-4">
        {activeTab === 'agent' ? (
          <AgentTab
            matterId={activeMatterId}
            word={word}
            onAppliedChange={() => setChangesRefresh((count) => count + 1)}
          />
        ) : null}
        {activeTab === 'changes' ? (
          <TrackedChangesTab word={word} refreshSignal={changesRefresh} />
        ) : null}
        {activeTab === 'verify' ? (
          <VerifyTab matterId={activeMatterId} word={word} />
        ) : null}
        {activeTab === 'redact' ? (
          <RedactTab
            matterId={activeMatterId}
            word={word}
            onAppliedChange={() => setChangesRefresh((count) => count + 1)}
          />
        ) : null}
        {activeTab === 'matter' ? (
          <MatterArtefactsTab matterId={activeMatterId} />
        ) : null}
      </main>
    </div>
  )
}
