import { Button } from '@obiter/ui'
import { Moon, Sun } from '@obiter/ui/icons'
import { SegmentedControl } from '../segmented-control'
import {
  setClientExportPackEnabled,
  setPassiveTimeTrailEnabled,
  useClientExportPackEnabled,
  usePassiveTimeTrailEnabled,
} from '../matter-tool-preferences'
import {
  setPreferredEditor,
  usePreferredEditor,
  type PreferredEditor,
} from '../preferred-editor'
import {
  setShellLayout,
  useShellLayout,
  type ShellLayout,
} from '../shell-layout'
import { setAppTheme, useThemeChoice, type ThemeChoice } from '../use-app-theme'
import { usePaletteActions } from '../command-palette'
import { SectionHeading } from './settings-fields'

const THEME_OPTIONS = [
  {
    value: 'light' as const,
    label: 'Light (default)',
    icon: <Sun size={12} aria-hidden />,
  },
  {
    value: 'dark' as const,
    label: 'Dark',
    icon: <Moon size={12} aria-hidden />,
  },
  { value: 'system' as const, label: 'Match system' },
]

const LAYOUT_OPTIONS = [
  { value: 'sidebar' as const, label: 'Sidebar' },
  { value: 'tabs' as const, label: 'Tabs' },
  { value: 'clean' as const, label: 'Clean' },
]

const EDITOR_OPTIONS = [
  { value: 'obiter' as const, label: 'Obiter Editor' },
  { value: 'word' as const, label: 'Microsoft Word' },
  { value: 'scribo' as const, label: 'Scribo (preview)' },
]

const TOGGLE_OPTIONS = [
  { value: 'off' as const, label: 'Off' },
  { value: 'on' as const, label: 'On' },
]

export function PreferencesSection({ active }: { active: boolean }) {
  const choice = useThemeChoice()
  const layout = useShellLayout()
  const preferredEditor = usePreferredEditor()
  const passiveTimeTrail = usePassiveTimeTrailEnabled()
  const clientExportPack = useClientExportPackEnabled()
  const { welcomeGuide: openWelcomeGuide } = usePaletteActions()

  return (
    <section
      hidden={!active}
      aria-label="Preferences"
      className="flex flex-col gap-6"
    >
      <SectionHeading
        id="settings-appearance-heading"
        level="h3"
        title="Appearance"
        description="Changes apply immediately and are kept on this device."
      />

      <div className="flex flex-wrap items-start justify-between gap-8">
        <div className="min-w-0 max-w-[21rem]">
          <p className="text-meta text-ink">Theme</p>
          <p className="mt-1 text-caption text-subtle">
            Light is the default. Dark suits a dim room, and Match system
            follows the setting on this computer.
          </p>
        </div>
        <SegmentedControl<ThemeChoice>
          label="Theme"
          value={choice}
          options={THEME_OPTIONS}
          onChange={setAppTheme}
        />
      </div>

      <div className="flex flex-wrap items-start justify-between gap-8">
        <div className="min-w-0 max-w-[21rem]">
          <p className="text-meta text-ink">Layout</p>
          <p className="mt-1 text-caption text-subtle">
            Sidebar keeps the module list beside the page, Tabs moves it into
            the title bar, and Clean hides it behind the Obiter mark.
          </p>
        </div>
        <SegmentedControl<ShellLayout>
          label="Layout"
          value={layout}
          options={LAYOUT_OPTIONS}
          onChange={setShellLayout}
        />
      </div>

      <div className="flex flex-wrap items-start justify-between gap-8 border-t border-line pt-6">
        <div className="min-w-0 max-w-[21rem]">
          <p className="text-meta text-ink">Preferred editor</p>
          <p className="mt-1 text-caption text-subtle">
            Choose whether Word documents open in Obiter’s built-in editor, the
            embedded Word editor (with Desktop “Open in Word” round-trip
            available when Microsoft Word is installed) or the Scribo editor
            preview. Saves are ingested as new immutable document versions.
          </p>
        </div>
        <SegmentedControl<PreferredEditor>
          label="Preferred editor"
          value={preferredEditor}
          options={EDITOR_OPTIONS}
          onChange={setPreferredEditor}
        />
      </div>

      <div className="flex flex-col gap-6 border-t border-line pt-6">
        <SectionHeading
          id="settings-matter-tools-heading"
          level="h3"
          title="Optional matter tools"
          description="Turn these on only if they fit your practice. Both are off by default and apply on this device."
        />

        <div className="flex flex-wrap items-start justify-between gap-8">
          <div className="min-w-0 max-w-[21rem]">
            <p className="text-meta text-ink">Passive time trail</p>
            <p className="mt-1 text-caption text-subtle">
              Drafts editable daily billable narratives on each matter from your
              own activity (edits, redactions, verifications, searches) with
              copy and CSV export. Nothing is billed or submitted automatically.
            </p>
          </div>
          <SegmentedControl<'off' | 'on'>
            label="Passive time trail"
            value={passiveTimeTrail ? 'on' : 'off'}
            options={TOGGLE_OPTIONS}
            onChange={(next) => setPassiveTimeTrailEnabled(next === 'on')}
          />
        </div>

        <div className="flex flex-wrap items-start justify-between gap-8">
          <div className="min-w-0 max-w-[21rem]">
            <p className="text-meta text-ink">Client &amp; court export pack</p>
            <p className="mt-1 text-caption text-subtle">
              Shows a one-click tamper-evident bundle export on matters
              combining clean document hashes, the redaction audit schedule,
              citation verification report, and an Ed25519-signed manifest.
            </p>
          </div>
          <SegmentedControl<'off' | 'on'>
            label="Client and court export pack"
            value={clientExportPack ? 'on' : 'off'}
            options={TOGGLE_OPTIONS}
            onChange={(next) => setClientExportPackEnabled(next === 'on')}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-8 border-t border-line pt-6">
        <div className="min-w-0 max-w-[21rem]">
          <p className="text-meta text-ink">Welcome guide</p>
          <p className="mt-1 text-caption text-subtle">
            A short tour of matters, Search, Redact, Verify, the agent and how
            your data is handled.
          </p>
        </div>
        <Button variant="secondary" onClick={openWelcomeGuide}>
          Show welcome guide
        </Button>
      </div>
    </section>
  )
}
