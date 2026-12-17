import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useToast } from '@obiter/ui'
import { apiFetch, apiFetchBlob } from '../../api'
import {
  documentsKeys,
  uploadMatterDocumentRequest,
  type DocumentDetailResponse,
  type DocumentVersionRecord,
} from '../../documents'
import {
  readDesktopBridge,
  type WordRoundtripSaveEvent,
  type WordRoundtripSession,
} from '../../lib/desktop-bridge'

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export type WordRoundtripState =
  | { status: 'idle' }
  | { status: 'opening' }
  | {
      status: 'watching'
      session: WordRoundtripSession
      lastSavedVersion?: number
    }
  | { status: 'ingesting'; session: WordRoundtripSession }
  | {
      status: 'conflict'
      session: WordRoundtripSession
      event: WordRoundtripSaveEvent
      latestVersionNumber: number
    }
  | { status: 'error'; message: string }

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

export function base64ToDocxFile(bytesBase64: string, filename: string): File {
  const binary = atob(bytesBase64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return new File([bytes], filename, { type: DOCX_MIME })
}

export function canUseWordRoundtrip(): boolean {
  const bridge = readDesktopBridge()
  return Boolean(
    bridge?.openInWord && bridge.closeWordSession && bridge.onWordDocumentSaved,
  )
}

export function useWordRoundtrip(options: {
  matterId: string
  documentId: string
  currentVersion: DocumentVersionRecord | null | undefined
  onVersionIngested?: () => void
}) {
  const { matterId, documentId, currentVersion, onVersionIngested } = options
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [state, setState] = useState<WordRoundtripState>({ status: 'idle' })
  const sessionRef = useRef<WordRoundtripSession | null>(null)
  const trackedBaseRef = useRef<{ versionId: string; sha256: string } | null>(
    null,
  )

  const ingestSavedEvent = useCallback(
    async (session: WordRoundtripSession, event: WordRoundtripSaveEvent) => {
      setState({ status: 'ingesting', session })
      try {
        const file = base64ToDocxFile(event.bytesBase64, event.filename)
        const uploaded = await uploadMatterDocumentRequest(matterId, file)
        trackedBaseRef.current = {
          versionId: uploaded.version.id,
          sha256: uploaded.version.contentSha256,
        }
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: documentsKeys.detail(documentId),
          }),
          queryClient.invalidateQueries({
            queryKey: documentsKeys.byMatter(matterId),
          }),
        ])
        setState({
          status: 'watching',
          session,
          lastSavedVersion: uploaded.version.versionNumber,
        })
        toast({
          title: `Saved Word changes as version v${uploaded.version.versionNumber}.`,
          tone: 'success',
        })
        onVersionIngested?.()
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Could not save Word changes as a new version.'
        setState({ status: 'error', message })
        toast({
          title: 'Word save could not be ingested',
          description: message,
          tone: 'danger',
        })
      }
    },
    [documentId, matterId, onVersionIngested, queryClient, toast],
  )

  useEffect(() => {
    const bridge = readDesktopBridge()
    if (!bridge?.onWordDocumentSaved) return

    return bridge.onWordDocumentSaved((event) => {
      const active = sessionRef.current
      if (!active || event.sessionId !== active.sessionId) return
      if (event.documentId !== documentId) return

      void (async () => {
        try {
          const latest = await apiFetch<DocumentDetailResponse>(
            `/api/documents/${documentId}`,
          )
          const latestVersion = latest.document.currentVersion
          const expected = trackedBaseRef.current ?? {
            versionId: active.baseVersionId,
            sha256: active.baseSha256,
          }
          const versionMatches =
            latest.document.currentVersionId === expected.versionId &&
            latestVersion?.contentSha256.toLowerCase() ===
              expected.sha256.toLowerCase()

          if (!versionMatches) {
            setState({
              status: 'conflict',
              session: active,
              event,
              latestVersionNumber: latestVersion?.versionNumber ?? 0,
            })
            return
          }

          await ingestSavedEvent(active, event)
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : 'Could not verify the current document version before saving.'
          setState({ status: 'error', message })
        }
      })()
    })
  }, [documentId, ingestSavedEvent])

  useEffect(() => {
    return () => {
      const active = sessionRef.current
      sessionRef.current = null
      trackedBaseRef.current = null
      if (active) {
        void readDesktopBridge()?.closeWordSession?.(active.sessionId)
      }
    }
  }, [documentId])

  const openInWord = useCallback(async () => {
    const bridge = readDesktopBridge()
    if (!bridge?.openInWord || !currentVersion) return

    setState({ status: 'opening' })
    try {
      const blob = await apiFetchBlob(
        `/api/documents/${documentId}/download?versionId=${encodeURIComponent(currentVersion.id)}`,
      )
      const bytes = new Uint8Array(await blob.arrayBuffer())
      const session = await bridge.openInWord({
        documentId,
        versionId: currentVersion.id,
        filename: currentVersion.filename,
        baseSha256: currentVersion.contentSha256,
        bytesBase64: bytesToBase64(bytes),
      })
      sessionRef.current = session
      trackedBaseRef.current = {
        versionId: session.baseVersionId,
        sha256: session.baseSha256,
      }
      setState({ status: 'watching', session })
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Could not open this document in Microsoft Word.'
      setState({ status: 'error', message })
      toast({
        title: 'Could not open in Microsoft Word',
        description: message,
        tone: 'danger',
      })
    }
  }, [currentVersion, documentId, toast])

  const closeSession = useCallback(async () => {
    const active = sessionRef.current
    sessionRef.current = null
    trackedBaseRef.current = null
    setState({ status: 'idle' })
    if (active) {
      await readDesktopBridge()?.closeWordSession?.(active.sessionId)
    }
  }, [])

  const resolveConflictSaveAsNewVersion = useCallback(async () => {
    if (state.status !== 'conflict') return
    await ingestSavedEvent(state.session, state.event)
  }, [ingestSavedEvent, state])

  return {
    supported: canUseWordRoundtrip(),
    state,
    openInWord,
    closeSession,
    resolveConflictSaveAsNewVersion,
  }
}
