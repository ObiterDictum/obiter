import '@obiter/test-dom'
import { afterEach, describe, expect, it } from 'bun:test'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import {
  commandDisabled,
  commandReason,
  setTrackChanges,
  trackChangesState,
} from './editor-test-commands'
import {
  mountWorkspace,
  multiParagraphModel,
  paragraph,
} from './docx-workspace-harness'

const DEFAULT_PLATFORM = navigator.platform
const DEFAULT_USER_AGENT = navigator.userAgent

const MAC_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
const WINDOWS_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'

function stubPlatform(platform: string, userAgent: string) {
  Object.defineProperty(window.navigator, 'platform', {
    value: platform,
    configurable: true,
  })
  Object.defineProperty(window.navigator, 'userAgent', {
    value: userAgent,
    configurable: true,
  })
  Object.defineProperty(window.navigator, 'userAgentData', {
    value: undefined,
    configurable: true,
  })
}

afterEach(() => {
  stubPlatform(DEFAULT_PLATFORM, DEFAULT_USER_AGENT)
  window.localStorage.removeItem('obiter.editor.toolbar-layout')
})

function mountDocument() {
  return mountWorkspace({
    models: { doc_1: multiParagraphModel([paragraph('p1', 'Hello')]) },
  })
}

function tab(name: string) {
  return screen.getByRole('tab', { name })
}

function tabs() {
  return within(
    screen.getByRole('tablist', { name: 'Ribbon tabs' }),
  ).getAllByRole('tab')
}

describe('ribbon tabs', () => {
  it('selects the Format tab by default and only one tab at a time', () => {
    mountDocument()

    expect(
      tabs().map((element) => element.getAttribute('aria-selected')),
    ).toEqual(['false', 'false', 'false', 'true', 'false', 'false'])
    expect(screen.getByRole('tabpanel', { name: 'Format' })).toBeTruthy()
  })

  it('switches the ribbon panel to the tab that was clicked', () => {
    mountDocument()

    fireEvent.click(tab('Insert'))

    expect(tab('Insert').getAttribute('aria-selected')).toBe('true')
    expect(tab('Format').getAttribute('aria-selected')).toBe('false')
    const panel = screen.getByRole('tabpanel', { name: 'Insert' })
    expect(within(panel).getByRole('button', { name: 'Insert table' }))
    expect(within(panel).queryByRole('button', { name: 'Bold' })).toBeNull()
  })

  it('moves between tabs with the arrow keys and wraps at the ends', () => {
    mountDocument()
    tab('Format').focus()

    fireEvent.keyDown(tab('Format'), { key: 'ArrowRight' })
    expect(document.activeElement).toBe(tab('Review'))
    expect(tab('Review').getAttribute('aria-selected')).toBe('true')

    fireEvent.keyDown(tab('Review'), { key: 'End' })
    expect(document.activeElement).toBe(tab('View'))

    fireEvent.keyDown(tab('View'), { key: 'ArrowRight' })
    expect(document.activeElement).toBe(tab('File'))

    fireEvent.keyDown(tab('File'), { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(tab('View'))
  })

  it('keeps one tab in the tab order as the selected tab moves', () => {
    mountDocument()

    fireEvent.click(tab('View'))

    expect(tabs().map((element) => element.getAttribute('tabindex'))).toEqual([
      '-1',
      '-1',
      '-1',
      '-1',
      '-1',
      '0',
    ])
  })

  it('keeps Save, Undo and Redo in the ribbon on every tab', () => {
    mountDocument()

    for (const name of ['Edit', 'Insert', 'Review', 'View']) {
      fireEvent.click(tab(name))
      for (const command of ['Save', 'Undo', 'Redo']) {
        expect(screen.getByRole('button', { name: command })).toBeTruthy()
      }
    }
  })

  it('shows File as a ribbon tab like the others', () => {
    mountDocument()

    fireEvent.click(tab('File'))

    const panel = screen.getByRole('tabpanel', { name: 'File' })
    expect(within(panel).getByRole('button', { name: 'Print' })).toBeTruthy()
    expect(within(panel).getByRole('button', { name: 'Export' })).toBeTruthy()
    expect(screen.queryByRole('menu', { name: 'File' })).toBeNull()
  })

  it('floats the toolbar at the bottom, hides it and brings it back', () => {
    mountDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Float toolbar' }))

    expect(screen.queryByRole('tablist', { name: 'Ribbon tabs' })).toBeNull()
    expect(
      document.querySelector('[data-floating-toolbar] [role="toolbar"]'),
    ).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Toolbar tab: Format' }),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Bold' })).toBeTruthy()
    expect(window.localStorage.getItem('obiter.editor.toolbar-layout')).toBe(
      'floating',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Hide toolbar' }))
    expect(
      screen.queryByRole('toolbar', { name: 'Document toolbar' }),
    ).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Show toolbar' }))
    expect(document.querySelector('[data-floating-toolbar]')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Dock toolbar at top' }))
    expect(screen.getByRole('tablist', { name: 'Ribbon tabs' })).toBeTruthy()
    expect(window.localStorage.getItem('obiter.editor.toolbar-layout')).toBe(
      'ribbon',
    )
  })
})

describe('ribbon commands', () => {
  it('shows a disabled command reason as its tooltip instead of a description line', () => {
    mountDocument()
    fireEvent.click(tab('Insert'))

    const insertTable = screen.getByRole('button', { name: 'Insert table' })
    expect(insertTable.hasAttribute('disabled')).toBe(true)
    expect(insertTable.getAttribute('title')).toBe(
      'Place the cursor in a paragraph to insert',
    )
  })

  it('renders a command hosted in the font panel only once', () => {
    mountDocument()

    expect(screen.queryByRole('button', { name: 'Strikethrough' })).toBeNull()
    expect(
      screen.getByRole('combobox', { name: 'Paragraph style' }),
    ).toBeTruthy()
  })

  it('exposes a reason on every disabled ribbon control', () => {
    mountDocument()
    const offenders = new Set<string>()
    const CONTROL_ROLES = [
      'button',
      'menuitem',
      'menuitemcheckbox',
      'menuitemradio',
    ] as const
    const collect = (root: ParentNode) => {
      for (const role of CONTROL_ROLES) {
        for (const element of within(root as HTMLElement).queryAllByRole(
          role,
        )) {
          if (
            commandDisabled(element) &&
            commandReason(element).trim() === ''
          ) {
            offenders.add(
              `${role} "${
                element.getAttribute('aria-label') ??
                element.textContent?.trim() ??
                '?'
              }"`,
            )
          }
        }
      }
    }
    const collectRibbon = () => {
      collect(document.body)
      for (const trigger of document.querySelectorAll<HTMLElement>(
        '[role="tabpanel"] [aria-haspopup="menu"]',
      )) {
        if (trigger.getAttribute('aria-expanded') === 'true') continue
        fireEvent.click(trigger)
        const menu = document.querySelector<HTMLElement>('[role="menu"]')
        if (menu) collect(menu)
        fireEvent.keyDown(document.activeElement ?? menu ?? document.body, {
          key: 'Escape',
        })
      }
    }

    collectRibbon()
    for (const name of ['Edit', 'Insert', 'Format', 'Review', 'View']) {
      fireEvent.click(tab(name))
      collectRibbon()
    }
    fireEvent.click(tab('File'))
    collectRibbon()
    fireEvent.click(tab('Format'))
    fireEvent.click(
      screen.getByRole('button', { name: 'Font, paragraph and page' }),
    )
    collect(screen.getByRole('dialog', { name: 'Font, paragraph and page' }))

    expect([...offenders]).toEqual([])
  })
})

describe('ribbon track changes', () => {
  it('keeps the tracking indicator out of the ribbon row', () => {
    mountWorkspace({
      models: {
        doc_1: {
          ...multiParagraphModel([paragraph('p1', 'Hello')]),
          trackRevisions: true,
        },
      },
    })

    const toolbar = screen.getByRole('toolbar', { name: 'Document toolbar' })
    expect(toolbar.textContent).not.toContain('Track changes on')
    expect(toolbar.querySelector('[data-track-changes]')).toBeNull()
  })

  it('turns tracking on from the Review tab', async () => {
    mountDocument()

    expect(trackChangesState()).toBe('false')
    setTrackChanges(true)

    await waitFor(() => expect(trackChangesState()).toBe('true'))
  })

  it('keeps the verify status and both verify actions in the Review tab', () => {
    mountDocument()

    fireEvent.click(tab('Review'))

    expect(
      screen
        .getByRole('button', { name: 'Track changes' })
        .getAttribute('aria-pressed'),
    ).toBe('false')
    expect(screen.getByRole('button', { name: 'Verify citations' }))
    expect(screen.getByRole('button', { name: 'Check citations' }))
  })
})

describe('ribbon platform shortcuts', () => {
  it('shows the command glyph for All commands on a Mac', async () => {
    stubPlatform('MacIntel', MAC_USER_AGENT)
    mountDocument()

    const button = screen.getByRole('button', { name: 'All commands' })
    expect(button.querySelector('kbd')).toBeNull()
    expect(button.querySelector('svg')).toBeTruthy()
    expect(button.getAttribute('aria-keyshortcuts')).toBe('Meta+Shift+P')

    fireEvent.focus(button)
    expect((await screen.findByRole('tooltip')).textContent).toBe(
      'All commands (⌘⇧P)',
    )
  })

  it('shows the platform keycap for All commands off a Mac', async () => {
    stubPlatform('Win32', WINDOWS_USER_AGENT)
    mountDocument()

    const button = screen.getByRole('button', { name: 'All commands' })
    expect(button.querySelector('svg')).toBeNull()
    expect(button.textContent).toBe('Ctrl+Shift+P')
    expect(button.getAttribute('aria-keyshortcuts')).toBe('Control+Shift+P')

    fireEvent.focus(button)
    expect((await screen.findByRole('tooltip')).textContent).toBe(
      'All commands (Ctrl+Shift+P)',
    )
  })
})

describe('ribbon collapsed groups', () => {
  it('keeps every table structure command in the Table tools menu', () => {
    mountDocument()
    fireEvent.click(tab('Insert'))

    const panel = screen.getByRole('tabpanel', { name: 'Insert' })
    expect(
      within(panel).getByRole('button', { name: 'Insert table' }),
    ).toBeTruthy()

    fireEvent.click(within(panel).getByRole('button', { name: 'Table tools' }))
    const menu = screen.getByRole('menu', { name: 'Table tools' })
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.getAttribute('aria-label')),
    ).toEqual([
      'Insert row above',
      'Insert row below',
      'Insert column left',
      'Insert column right',
      'Delete row',
      'Delete column',
      'Delete table',
    ])
  })

  it('keeps the reason a collapsed command is unavailable on its menu item', () => {
    mountDocument()
    fireEvent.click(tab('Insert'))
    fireEvent.click(
      within(screen.getByRole('tabpanel', { name: 'Insert' })).getByRole(
        'button',
        { name: 'Table tools' },
      ),
    )

    const menu = screen.getByRole('menu', { name: 'Table tools' })
    const insertRow = within(menu).getByRole('menuitem', {
      name: 'Insert row above',
    })
    expect(commandDisabled(insertRow)).toBe(true)
    expect(
      within(insertRow).getByText('Place the cursor in a table cell'),
    ).toBeTruthy()
  })

  it('keeps the authorities commands in the Authorities menu', () => {
    mountDocument()
    fireEvent.click(tab('Insert'))
    fireEvent.click(
      within(screen.getByRole('tabpanel', { name: 'Insert' })).getByRole(
        'button',
        { name: 'Authorities' },
      ),
    )

    const menu = screen.getByRole('menu', { name: 'Authorities' })
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.getAttribute('aria-label')),
    ).toEqual([
      'Insert authority',
      'Table of authorities',
      'Update table of authorities',
      'Mark defined term',
    ])
  })
})
