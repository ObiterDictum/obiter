import { describe, expect, it } from 'bun:test'

import { workspaceKeys } from './document-workspace-queries'

describe('workspace query keys', () => {
  it('caches every version-aware read under the version id, never the current key', () => {
    const versionAware = [
      workspaceKeys.model,
      workspaceKeys.pdfView,
      workspaceKeys.text,
      workspaceKeys.trackedChanges,
      workspaceKeys.media,
    ]

    for (const build of versionAware) {
      expect(build('doc_1', 'ver_2')).not.toEqual(build('doc_1'))
    }
  })
})
