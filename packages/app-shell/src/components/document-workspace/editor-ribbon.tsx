import {
  Fragment,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import {
  KeyboardHint,
  Menu,
  MenuContent,
  MenuRadioGroup,
  MenuTrigger,
  cn,
} from '@obiter/ui'
import {
  AlignBottom,
  AlignTop,
  ArrowClockwise,
  ArrowCounterClockwise,
  CaretDown,
  CaretUp,
  Command,
  FloppyDisk,
} from '@obiter/ui/icons'
import {
  formatShortcut,
  shortcutAttribute,
  useIsMacPlatform,
} from '../../keyboard-platform'
import {
  EditorIconButton,
  EditorMenuItem,
  EditorSelect,
  EditorTextButton,
} from './editor-controls'
import { refocusCaret } from './document-actions'
import type {
  EditorChromeProps,
  EditorCommand,
  EditorMenu,
  EditorMenuGroup,
  EditorMenuId,
} from './editor-commands'
import { ALL_COMMANDS_SHORTCUT, EDITING_HINT } from './editor-commands'
import type { ToolbarLayout } from './toolbar-layout'

const DEFAULT_TAB_ID: EditorMenuId = 'format'

type EditorRibbonProps = {
  menus: readonly EditorMenu[]
  props: EditorChromeProps
  onOpenPalette: () => void
  layout?: ToolbarLayout
  onLayout?: (layout: ToolbarLayout) => void
}

function tabClassName(selected: boolean) {
  return cn(
    'inline-flex h-7 items-center rounded-sm px-2.5 text-caption whitespace-nowrap transition-colors duration-150',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
    selected ? 'bg-fill text-ink' : 'text-muted hover:bg-hover hover:text-ink',
    'data-[popup-open]:bg-fill data-[popup-open]:text-ink',
  )
}

export function EditorRibbon({
  menus,
  props,
  onOpenPalette,
  layout = 'ribbon',
  onLayout,
}: EditorRibbonProps) {
  const [selectedId, setSelectedId] = useState<EditorMenuId>(
    menus.some((menu) => menu.id === DEFAULT_TAB_ID)
      ? DEFAULT_TAB_ID
      : (menus[0]?.id ?? DEFAULT_TAB_ID),
  )
  const [shownLayout, setShownLayout] = useState<ToolbarLayout>(
    layout === 'hidden' ? 'ribbon' : layout,
  )
  const tabRefs = useRef(new Map<EditorMenuId, HTMLButtonElement>())
  const active = menus.find((menu) => menu.id === selectedId) ?? menus[0]

  const selectTab = (id: EditorMenuId, keepTabFocus: boolean) => {
    setSelectedId(id)
    if (keepTabFocus) tabRefs.current.get(id)?.focus()
    else refocusCaret()
  }

  const changeLayout = (next: ToolbarLayout) => {
    if (next !== 'hidden') setShownLayout(next)
    onLayout?.(next)
  }

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!active) return
    const index = menus.findIndex((menu) => menu.id === active.id)
    const next = nextTabIndex(event.key, index, menus.length)
    if (next === undefined) return
    const target = menus[next]
    if (!target) return
    event.preventDefault()
    selectTab(target.id, true)
  }

  const panel = active ? (
    <div
      role="tabpanel"
      id={panelId(active.id)}
      aria-labelledby={tabId(active.id)}
      className="flex shrink-0 items-center"
    >
      {active.groups.map((group) => (
        <RibbonGroup key={group.label} group={group} />
      ))}
    </div>
  ) : null

  if (layout === 'hidden') {
    return (
      <div className="pointer-events-none fixed right-4 bottom-4 z-40">
        <div className="pointer-events-auto rounded-full border border-line bg-raised p-1 shadow-lg">
          <EditorIconButton
            label="Show toolbar"
            hint="Show toolbar"
            onClick={() => changeLayout(shownLayout)}
            icon={<CaretUp size={16} aria-hidden />}
          />
        </div>
      </div>
    )
  }

  if (layout === 'floating') {
    return (
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
        <div
          data-floating-toolbar
          className="pointer-events-auto flex max-w-full min-w-0 items-center gap-1 rounded-full border border-line bg-raised px-2 py-1 shadow-lg"
        >
          <TabPicker
            menus={menus}
            active={active}
            onSelect={(id) => selectTab(id, false)}
          />
          <ToolbarDivider />
          <div
            data-editor-toolbar
            role="toolbar"
            aria-label="Document toolbar"
            className="flex min-w-0 items-center gap-1 overflow-x-auto"
          >
            <RibbonQuickAccess props={props} />
            <ToolbarDivider />
            {panel}
          </div>
          <ToolbarDivider />
          <AllCommands onOpenPalette={onOpenPalette} />
          <EditorIconButton
            label="Dock toolbar at top"
            hint="Dock toolbar at top"
            onClick={() => changeLayout('ribbon')}
            icon={<AlignTop size={16} aria-hidden />}
          />
          <EditorIconButton
            label="Hide toolbar"
            hint="Hide toolbar"
            onClick={() => changeLayout('hidden')}
            icon={<CaretDown size={16} aria-hidden />}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-line bg-surface px-3 py-1">
      <div
        role="tablist"
        aria-label="Ribbon tabs"
        className="flex shrink-0 items-center gap-0.5"
        onKeyDown={onTabKeyDown}
      >
        {menus.map((menu) => {
          const selected = menu.id === active?.id
          return (
            <button
              key={menu.id}
              ref={(node) => {
                if (node) tabRefs.current.set(menu.id, node)
                else tabRefs.current.delete(menu.id)
              }}
              type="button"
              role="tab"
              id={tabId(menu.id)}
              aria-selected={selected}
              aria-controls={panelId(menu.id)}
              tabIndex={selected ? 0 : -1}
              className={tabClassName(selected)}
              onClick={(event) => selectTab(menu.id, event.detail === 0)}
            >
              {menu.label}
            </button>
          )
        })}
      </div>
      <ToolbarDivider />
      <div
        data-editor-toolbar
        role="toolbar"
        aria-label="Document toolbar"
        className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
      >
        <RibbonQuickAccess props={props} />
        <ToolbarDivider />
        {panel}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {onLayout ? (
          <EditorIconButton
            label="Float toolbar"
            hint="Float the toolbar at the bottom of the page"
            onClick={() => changeLayout('floating')}
            icon={<AlignBottom size={16} aria-hidden />}
          />
        ) : null}
        <AllCommands onOpenPalette={onOpenPalette} />
      </div>
    </div>
  )
}

function TabPicker({
  menus,
  active,
  onSelect,
}: {
  menus: readonly EditorMenu[]
  active: EditorMenu | undefined
  onSelect: (id: EditorMenuId) => void
}) {
  return (
    <Menu modal={false}>
      <MenuTrigger
        render={
          <button
            type="button"
            aria-label={`Toolbar tab: ${active?.label ?? ''}`}
            className={cn(tabClassName(false), 'gap-1 text-ink')}
          />
        }
      >
        {active?.label}
        <CaretUp size={10} aria-hidden />
      </MenuTrigger>
      <MenuContent align="start" aria-label="Toolbar tabs" className="w-44 p-1">
        <MenuRadioGroup value={active?.label ?? null}>
          {menus.map((menu) => (
            <EditorMenuItem
              key={menu.id}
              kind="radio"
              label={menu.label}
              checked={menu.id === active?.id}
              onSelect={() => onSelect(menu.id)}
            />
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  )
}

function AllCommands({ onOpenPalette }: { onOpenPalette: () => void }) {
  const isMac = useIsMacPlatform()
  const shortcut = formatShortcut(ALL_COMMANDS_SHORTCUT, isMac)
  return (
    <EditorIconButton
      label="All commands"
      hint={`All commands (${shortcut})`}
      keyshortcuts={shortcutAttribute(ALL_COMMANDS_SHORTCUT, isMac)}
      onClick={onOpenPalette}
      className="w-auto px-1.5"
      icon={
        isMac ? (
          <Command size={16} aria-hidden />
        ) : (
          <KeyboardHint aria-hidden>{shortcut}</KeyboardHint>
        )
      }
    />
  )
}

function nextTabIndex(key: string, index: number, count: number) {
  if (count === 0) return undefined
  if (key === 'ArrowRight') return (index + 1) % count
  if (key === 'ArrowLeft') return (index - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return undefined
}

function tabId(id: EditorMenuId) {
  return `ribbon-tab-${id}`
}

function panelId(id: EditorMenuId) {
  return `ribbon-panel-${id}`
}

function RibbonQuickAccess({ props }: { props: EditorChromeProps }) {
  return (
    <div
      role="group"
      aria-label="Quick access"
      className="flex shrink-0 items-center gap-1"
    >
      <EditorIconButton
        label="Save"
        hint={`Save (${formatShortcut(['primary', 'S'])})`}
        disabled={!props.canSave}
        disabledReason={props.saveReason}
        onClick={props.onSave}
        icon={<FloppyDisk size={16} aria-hidden />}
      />
      <EditorIconButton
        label="Undo"
        hint={`Undo (${formatShortcut(['primary', 'Z'])})`}
        disabled={!props.canEdit || !props.canUndo}
        disabledReason={
          !props.canEdit
            ? EDITING_HINT
            : props.canUndo
              ? undefined
              : 'Nothing to undo'
        }
        onClick={props.onUndo}
        icon={<ArrowCounterClockwise size={16} aria-hidden />}
      />
      <EditorIconButton
        label="Redo"
        hint={`Redo (${formatShortcut(['primary', 'shift', 'Z'])})`}
        disabled={!props.canEdit || !props.canRedo}
        disabledReason={
          !props.canEdit
            ? EDITING_HINT
            : props.canRedo
              ? undefined
              : 'Nothing to redo'
        }
        onClick={props.onRedo}
        icon={<ArrowClockwise size={16} aria-hidden />}
      />
    </div>
  )
}

function ToolbarDivider() {
  return (
    <div className="mx-1 h-5 w-px shrink-0 self-center bg-line" aria-hidden />
  )
}

function RibbonGroup({ group }: { group: EditorMenuGroup }) {
  const commands = group.commands.filter(
    (command) => command.host === undefined,
  )
  const selected = commands.filter((command) => command.checked !== undefined)
  const buttons = commands.filter(
    (command) => command.checked === undefined && !command.menuOnly,
  )
  const menuCommands = group.dropdown
    ? commands.filter((command) => command.menuOnly)
    : []
  if (!group.dropdown && !group.select && buttons.length === 0) return null
  return (
    <div
      role="group"
      aria-label={group.label}
      title={group.label}
      className="flex shrink-0 items-center border-e border-line px-1.5 last:border-e-0"
    >
      <div className="flex items-center gap-1">
        {group.select ? (
          <EditorSelect
            label={group.select.label ?? group.label}
            className="w-30"
            value={selected.find((command) => command.checked)?.id ?? ''}
            options={selected.map((command) => ({
              value: command.id,
              label: command.label,
            }))}
            placeholder={group.select.placeholder}
            disabled={selected.every(isUnavailable)}
            disabledReason={
              selected.find((command) => command.disabled)?.disabledReason
            }
            onChange={(id) => {
              const command = selected.find((item) => item.id === id)
              if (command) runCommand(command)
            }}
          />
        ) : null}
        {buttons.map((command) => (
          <RibbonCommand key={command.id} command={command} />
        ))}
        {group.dropdown ? (
          <RibbonGroupMenu
            label={group.dropdown.label}
            icon={group.dropdown.icon}
            commands={menuCommands}
          />
        ) : null}
      </div>
    </div>
  )
}

function useCaretRefocus() {
  const refocusAfterClose = useRef(false)
  return {
    onCommand: (command: EditorCommand) => {
      refocusAfterClose.current = !command.stayOpen && !command.opensSurface
    },
    onOpenChangeComplete: (open: boolean) => {
      if (open || !refocusAfterClose.current) return
      refocusAfterClose.current = false
      refocusCaret()
    },
  }
}

function RibbonGroupMenu({
  label,
  icon,
  commands,
}: {
  label: string
  icon: ReactNode
  commands: readonly EditorCommand[]
}) {
  const refocus = useCaretRefocus()
  return (
    <Menu modal={false} onOpenChangeComplete={refocus.onOpenChangeComplete}>
      <MenuTrigger
        render={
          <button
            type="button"
            aria-label={label}
            className={cn(
              'inline-flex h-7 items-center gap-0.5 rounded-sm px-1.5 text-muted transition-colors duration-150',
              'hover:bg-hover hover:text-ink',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              'data-[popup-open]:bg-fill data-[popup-open]:text-ink',
            )}
          />
        }
      >
        {icon}
        <CaretDown size={10} aria-hidden />
      </MenuTrigger>
      <MenuContent
        align="start"
        aria-label={label}
        className="w-64 overflow-y-auto p-1"
      >
        <MenuGroupCommands commands={commands} onEdit={refocus.onCommand} />
      </MenuContent>
    </Menu>
  )
}

function isUnavailable(command: EditorCommand) {
  return Boolean(command.disabled || command.soon)
}

function runCommand(command: EditorCommand) {
  if (isUnavailable(command)) return
  command.run?.()
}

function RibbonCommand({ command }: { command: EditorCommand }) {
  const hint = commandHint(command)
  const keyshortcuts = command.shortcut
    ? shortcutAttribute(command.shortcut)
    : undefined
  if (command.icon) {
    return (
      <EditorIconButton
        label={command.label}
        status={command.status}
        pressed={command.pressed}
        disabled={command.disabled}
        soon={command.soon}
        disabledReason={command.disabledReason}
        hint={hint}
        keyshortcuts={keyshortcuts}
        onClick={command.run}
        icon={command.icon}
      />
    )
  }
  return (
    <EditorTextButton
      label={command.label}
      status={command.status}
      pressed={command.pressed}
      disabled={command.disabled}
      soon={command.soon}
      disabledReason={command.disabledReason}
      hint={hint}
      keyshortcuts={keyshortcuts}
      onClick={command.run}
      className="max-w-none"
    />
  )
}

function commandHint(command: EditorCommand): string | undefined {
  const shortcut = command.shortcut
    ? formatShortcut(command.shortcut)
    : undefined
  const label = shortcut ? `${command.label} (${shortcut})` : command.label
  if (command.hint)
    return shortcut ? `${command.hint} (${shortcut})` : command.hint
  return shortcut ? label : undefined
}

function MenuGroupCommands({
  commands,
  onEdit,
}: {
  commands: readonly EditorCommand[]
  onEdit: (command: EditorCommand) => void
}) {
  const segments: Array<{
    kind: 'radio' | 'plain'
    commands: EditorCommand[]
  }> = []
  for (const command of commands) {
    const kind = command.checked !== undefined ? 'radio' : 'plain'
    const tail = segments[segments.length - 1]
    if (tail && tail.kind === kind) tail.commands.push(command)
    else segments.push({ kind, commands: [command] })
  }
  return (
    <>
      {segments.map((segment) => {
        const rows: ReactNode[] = segment.commands.map((command) => (
          <EditorMenuItem
            key={command.id}
            kind={segment.kind === 'radio' ? 'radio' : undefined}
            label={command.label}
            status={command.status}
            icon={command.icon}
            hint={command.hint}
            shortcut={command.shortcut}
            pressed={command.pressed}
            checked={command.checked}
            disabled={command.disabled}
            disabledReason={command.disabledReason}
            soon={command.soon}
            closeOnClick={!command.stayOpen}
            onSelect={
              command.run
                ? () => {
                    onEdit(command)
                    command.run?.()
                  }
                : undefined
            }
          />
        ))
        const first = segment.commands[0]
        if (segment.kind === 'radio') {
          const checked = segment.commands.find(
            (command) => command.checked === true,
          )
          return (
            <MenuRadioGroup
              key={`radio-${first?.id ?? ''}`}
              value={checked?.label ?? null}
            >
              {rows}
            </MenuRadioGroup>
          )
        }
        return <Fragment key={`plain-${first?.id ?? ''}`}>{rows}</Fragment>
      })}
    </>
  )
}
