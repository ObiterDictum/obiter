import type { ReactNode } from 'react'

import type { CitationStyle } from '../../document-preferences'
import type {
  DocumentClipboardToolbar,
  DocumentFindToolbar,
  DocumentFormatToolbar,
  DocumentMarkingsToolbar,
  DocumentReviewToolbar,
  LegalChecksFocus,
} from './ribbon-types'
import type { InsertRibbonProps } from './use-insert-ribbon'
import type { ToolbarLayout } from './toolbar-layout'
import type { PictureSizeControl } from './picture-size-toolbar'

export type EditorMenuId =
  'file' | 'edit' | 'insert' | 'format' | 'review' | 'view'

type EditorCommandHost = 'quick-access' | 'font-panel'

export type EditorCommand = {
  id: string
  label: string
  status?: string
  icon?: ReactNode
  shortcut?: readonly string[]
  hint?: string
  pressed?: boolean
  checked?: boolean
  disabled?: boolean
  disabledReason?: string
  soon?: boolean | string
  stayOpen?: boolean
  opensSurface?: boolean
  hidden?: boolean
  host?: EditorCommandHost
  run?: () => void
}

export const ALL_COMMANDS_SHORTCUT = ['primary', 'shift', 'P'] as const

export type EditorMenuGroup = {
  label: string
  commands: EditorCommand[]
  select?: { label?: string; placeholder?: string }
}

export type EditorMenu = {
  id: EditorMenuId
  label: string
  groups: readonly EditorMenuGroup[]
}

export type EditorChromeProps = InsertRibbonProps & {
  canEdit: boolean
  trackChanges: boolean
  zoom: number
  commentsOpen: boolean
  changesOpen: boolean
  authoritiesOpen: boolean
  infoOpen: boolean
  commentCount: number
  changeCount: number
  canUndo?: boolean
  canRedo?: boolean
  onToggleComments: () => void
  onToggleChanges: () => void
  onToggleAuthorities: () => void
  onToggleInfo?: () => void
  onInsertAuthorityText: (citation: string) => void
  canInsertAuthority: boolean
  citationStyle: CitationStyle
  onCitationStyle?: (style: CitationStyle) => void
  legalChecks?: {
    open: LegalChecksFocus | null
    onOpen: (focus: LegalChecksFocus) => void
  }
  onOpenVerify?: () => void
  onToggleTrackChanges: () => void
  onZoom: (next: number) => void
  onExportText: () => void
  onExportShareSafe: () => void
  onPrint: () => void
  onUndo: () => void
  onRedo: () => void
  onInsertParagraph: () => void
  onDeleteParagraph: () => void
  deleteParagraphReason?: string
  format?: DocumentFormatToolbar
  picture?: PictureSizeControl
  clipboard?: DocumentClipboardToolbar
  find?: DocumentFindToolbar
  review?: DocumentReviewToolbar
  markings?: DocumentMarkingsToolbar
  view: 'print' | 'web'
  onView: (view: 'print' | 'web') => void
  rulerOn: boolean
  onToggleRuler: () => void
  navOpen: boolean
  onToggleNavPane: () => void
  spelling: boolean
  onToggleSpelling: () => void
  onOpenCompare?: () => void
  verify?: {
    available: boolean
    reason: string
    pending: boolean
    label?: string
    detail?: string
    onCheck?: () => void
  }
  onSave: () => void
  canSave: boolean
  saveReason?: string
}

export type EditorChromeActions = {
  openFormatting: () => void
  openFind: () => void
  openPalette: () => void
  openTable: () => void
  openLink: () => void
  openCrossReference: () => void
  openAuthority: () => void
  closeStory: () => void
  toolbarLayout?: ToolbarLayout
  onToolbarLayout?: (layout: ToolbarLayout) => void
}

export const EDITING_HINT = 'Requires an editable document.'
