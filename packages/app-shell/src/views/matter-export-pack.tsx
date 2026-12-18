import { useState } from 'react'
import { Button } from '@obiter/ui'
import { DownloadSimple, ShieldCheck } from '@obiter/ui/icons'
import type { MatterExportPackResponse } from '@obiter/contracts'
import { ApiError } from '../api'
import { useClientExportPackEnabled } from '../matter-tool-preferences'
import { useGenerateMatterExportPack } from '../matter-tools'
import { ErrorNotice } from './settings-fields'

function downloadPackJson(pack: MatterExportPackResponse) {
  const blob = new Blob([JSON.stringify(pack, null, 2)], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${pack.matterName.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}-export-pack.json`
  link.click()
  URL.revokeObjectURL(url)
}

export function MatterExportPackSection({
  matterId,
  matterName,
}: {
  matterId: string
  matterName: string
}) {
  const enabled = useClientExportPackEnabled()
  const generatePack = useGenerateMatterExportPack(matterId)
  const [lastPack, setLastPack] = useState<MatterExportPackResponse | null>(
    null,
  )

  if (!enabled) return null

  async function handleGenerate() {
    const pack = await generatePack.mutateAsync()
    setLastPack(pack)
    downloadPackJson(pack)
  }

  return (
    <section aria-labelledby="matter-export-pack" className="min-w-0">
      <div className="rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-xl">
            <div className="flex items-center gap-2">
              <ShieldCheck size={15} className="text-muted" aria-hidden />
              <h2 id="matter-export-pack" className="text-section text-ink">
                Client &amp; court export pack
              </h2>
            </div>
            <p className="mt-1 text-caption text-subtle">
              Generates a tamper-evident bundle manifest for {matterName} with
              clean document SHA-256 hashes (internal comments stripped), the
              redaction audit schedule, citation verification summary, and an
              Ed25519 signature.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={generatePack.isPending}
            onClick={() => void handleGenerate()}
          >
            <DownloadSimple size={13} aria-hidden />
            {generatePack.isPending ? 'Generating…' : 'Export pack'}
          </Button>
        </div>

        {generatePack.isError ? (
          <div className="mt-3">
            <ErrorNotice
              message={
                generatePack.error instanceof ApiError
                  ? generatePack.error.message
                  : 'Export pack could not be generated.'
              }
            />
          </div>
        ) : null}

        {lastPack ? (
          <div
            role="status"
            className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-line/70 bg-surface-subtle/50 px-3 py-2 text-caption text-muted"
          >
            <span>
              {lastPack.documents.length}{' '}
              {lastPack.documents.length === 1 ? 'document' : 'documents'}
            </span>
            <span>
              {lastPack.redactionSchedule.length} redaction{' '}
              {lastPack.redactionSchedule.length === 1 ? 'run' : 'runs'}
            </span>
            <span>
              {lastPack.verificationReport.length} verification{' '}
              {lastPack.verificationReport.length === 1 ? 'run' : 'runs'}
            </span>
            <span>
              {lastPack.signatureAlgorithm === 'ed25519' && lastPack.keyId
                ? `Signed (${lastPack.keyId})`
                : 'Unsigned (server signing key not configured)'}
            </span>
            <span className="font-mono text-subtle">
              sha256:{lastPack.manifestSha256.slice(0, 12)}…
            </span>
          </div>
        ) : null}
      </div>
    </section>
  )
}
