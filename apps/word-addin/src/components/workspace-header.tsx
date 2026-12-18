import type { WordAddinMatter, WordAddinSession } from '../api/client'

export function WorkspaceHeader({
  session,
  matters,
  activeMatterId,
  switchingWorkspace,
  onSwitchWorkspace,
  onSelectMatter,
}: {
  session: WordAddinSession
  matters: WordAddinMatter[]
  activeMatterId: string
  switchingWorkspace: boolean
  onSwitchWorkspace: (organisationId: string) => void
  onSelectMatter: (matterId: string) => void
}) {
  return (
    <header className="flex flex-col gap-2.5 border-b border-hairline bg-surface px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold tracking-tight text-ink">Obiter</span>
        <span className="truncate text-caption text-muted">
          {session.user.name ?? session.user.email}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-caption text-subtle">
          <span>Workspace</span>
          <select
            aria-label="Workspace"
            disabled={switchingWorkspace || session.organisations.length === 0}
            value={session.activeOrganisationId ?? ''}
            onChange={(event) => onSwitchWorkspace(event.target.value)}
            className="rounded-md border border-hairline bg-canvas px-2 py-1.5 text-meta text-ink"
          >
            {session.organisations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
                {org.kind === 'personal' ? ' (Personal)' : ''}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-caption text-subtle">
          <span>Matter</span>
          <select
            aria-label="Matter"
            disabled={matters.length === 0}
            value={activeMatterId}
            onChange={(event) => onSelectMatter(event.target.value)}
            className="rounded-md border border-hairline bg-canvas px-2 py-1.5 text-meta text-ink"
          >
            {matters.length === 0 ? (
              <option value="">No matters</option>
            ) : (
              matters.map((matter) => (
                <option key={matter.id} value={matter.id}>
                  {matter.name}
                </option>
              ))
            )}
          </select>
        </label>
      </div>
    </header>
  )
}
