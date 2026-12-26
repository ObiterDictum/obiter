import '@obiter/test-dom'
import { Suspense, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test'
import { vi } from '../../../../scripts/test/vitest-compat'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { ToastProvider } from '@obiter/ui'

const tanstackReactRouterModuleKeys = Object.fromEntries(
  Object.keys(await import('@tanstack/react-router')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('@tanstack/react-router', () =>
  Object.assign(
    { ...tanstackReactRouterModuleKeys },
    (() => ({
      Link: ({
        children,
        to,
        params,
        ...props
      }: {
        children: ReactNode
        to: string
        params?: { _splat?: string } & Record<string, string>
        [key: string]: unknown
      }) => (
        <a
          href={(to ?? '').replace(/\/\$$/, `/${params?._splat ?? ''}`)}
          {...props}
        >
          {children}
        </a>
      ),
      useNavigate: () => () => undefined,
    }))(),
  ),
)

const { LegislationProvisionView } = await import('./LegislationProvisionView')

const CURRENT_PAYLOAD = {
  provision: {
    id: 'ukpga/2010/15/section/13',
    documentIdentity: 'ukpga/2010/15',
    title: 'Equality Act 2010',
    year: 2010,
    provisionLabel: 's. 13',
    labelPath: 'section/13',
    extent: 'E+W+S',
    legislationStatus: 'current' as const,
    effectsCheckedAt: '2026-09-10T15:24:41.000Z',
    text: 'Direct discrimination applies here.',
    officialUrl: 'https://www.legislation.gov.uk/ukpga/2010/15/section/13',
    sourceUrl: 'https://www.legislation.gov.uk/ukpga/2010/15',
    canonicalUrl: '/ln/ukpga/2010/15/section/13',
  },
}

const WITHHELD_PAYLOAD = {
  provision: {
    ...CURRENT_PAYLOAD.provision,
    id: 'ukpga/2010/15/section/80',
    provisionLabel: 's. 80',
    labelPath: 'section/80',
    legislationStatus: 'amended_not_held' as const,
    text: 'Stored wording before the recorded changes.',
    effectsCheckedAt: '2026-11-12T09:00:00.000Z',
    officialUrl: 'https://www.legislation.gov.uk/ukpga/2010/15/section/80',
    notice:
      'This provision is affected by amendments that have been recorded but not yet applied.',
    canonicalUrl: '/ln/ukpga/2010/15/section/80',
  },
}

const REPEALED_PAYLOAD = {
  provision: {
    ...CURRENT_PAYLOAD.provision,
    id: 'ukpga/2010/15/section/40',
    provisionLabel: 's. 40',
    labelPath: 'section/40',
    legislationStatus: 'repealed' as const,
    repealedFrom: '2013-10-01',
    text: undefined,
    officialUrl: 'https://www.legislation.gov.uk/ukpga/2010/15/section/40',
    notice:
      'This provision has been repealed with effect from 2013-10-01, so it has no current wording.',
    canonicalUrl: '/ln/ukpga/2010/15/section/40',
    amendments: {
      truncated: false,
      items: [
        {
          id: 'lex:1',
          effect: 'Repealed',
          changedProvision: 's. 40(2)-(4)',
          changedLabelPath: 'section/40/2',
          affecting: {
            identity: 'ukpga/2013/24',
            citation: 'Enterprise and Regulatory Reform Act 2013',
            provision: 's. 65',
            href: '/ln/ukpga/2013/24/section/65',
            officialUrl:
              'https://www.legislation.gov.uk/ukpga/2013/24/section/65',
          },
          inForceDate: '2013-10-01',
          applied: true,
          prospective: false,
        },
        {
          id: 'lex:2',
          effect: 'Coming into force',
          changedProvision: 's. 40',
          changedLabelPath: 'section/40',
          affecting: {
            identity: 'uksi/2010/2317',
            citation: 'SI 2010/2317',
            provision: 'art. 2',
            href: null,
            officialUrl: 'https://www.legislation.gov.uk/uksi/2010/2317',
          },
          inForceDate: null,
          applied: null,
          prospective: null,
        },
      ],
    },
  },
}

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as Response
}

function renderView(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  return render(
    <ToastProvider>
      <QueryClientProvider client={queryClient}>
        <Suspense fallback={<div>Loading</div>}>
          <LegislationProvisionView provisionPath={path} />
        </Suspense>
      </QueryClientProvider>
    </ToastProvider>,
  )
}

describe('LegislationProvisionView', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/section/13')) return jsonResponse(CURRENT_PAYLOAD)
        if (url.includes('/section/80')) return jsonResponse(WITHHELD_PAYLOAD)
        if (url.includes('/section/40')) return jsonResponse(REPEALED_PAYLOAD)
        return jsonResponse({}, false, 404)
      }),
    )
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('shows the full provision text, parent Act, extent, and official link', async () => {
    renderView('ukpga/2010/15/section/13')
    expect(
      await screen.findByText('Direct discrimination applies here.'),
    ).toBeTruthy()
    expect(screen.getAllByText('Equality Act 2010').length).toBeGreaterThan(0)
    expect(
      screen.getAllByText('England, Wales and Scotland').length,
    ).toBeGreaterThan(0)
    expect(
      screen.getAllByText('No unapplied amendments').length,
    ).toBeGreaterThan(0)
    expect(
      screen.getAllByText('Checked against legislation.gov.uk on 10 Sept 2026')
        .length,
    ).toBeGreaterThan(0)
    expect(
      screen
        .getAllByRole('link', { name: 'Open original' })[0]
        ?.getAttribute('href'),
    ).toBe('https://www.legislation.gov.uk/ukpga/2010/15/section/13')
  })

  it('shows stored wording under a warning when changes are not yet applied', async () => {
    renderView('ukpga/2010/15/section/80')
    expect(
      await screen.findByText(
        'This provision is affected by amendments that have been recorded but not yet applied.',
        { exact: false },
      ),
    ).toBeTruthy()
    expect(
      screen.getByText('Check before relying on this', { selector: 'p' }),
    ).toBeTruthy()
    expect(screen.getByText(/amendments that have been recorded/)).toBeTruthy()
    expect(
      screen.getByText(
        /last checked against legislation.gov.uk on 12 Nov 2026/,
      ),
    ).toBeTruthy()
    expect(
      screen.getByText('Stored wording before the recorded changes.'),
    ).toBeTruthy()
    expect(
      screen
        .getByRole('link', { name: 'Read the official version' })
        .getAttribute('href'),
    ).toBe('https://www.legislation.gov.uk/ukpga/2010/15/section/80')
    const banner = document.querySelector(
      '[data-legislation-status="amended_not_held"]',
    )
    if (!banner) throw new Error('Expected a warning banner')
    expect(
      screen.getByText('Check before relying on this', { selector: 'p' })
        .className,
    ).toContain('text-warning')
    expect(screen.getByRole('note').className).toContain('text-muted')
    expect(
      screen.getByRole('link', { name: 'Read the official version' }).className,
    ).toContain('text-ink')
    expect(document.body.textContent).not.toContain('changes not yet applied')
  })

  it('never shows green or an assumed reason for an unrecognised status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          provision: {
            ...CURRENT_PAYLOAD.provision,
            id: 'ukpga/2010/15/section/91',
            provisionLabel: 's. 91',
            labelPath: 'section/91',
            legislationStatus: 'unrecognised',
            text: 'Wording under an unrecognised status.',
            notice: undefined,
            officialUrl:
              'https://www.legislation.gov.uk/ukpga/2010/15/section/91',
            canonicalUrl: '/ln/ukpga/2010/15/section/91',
          },
        }),
      ),
    )
    renderView('ukpga/2010/15/section/91')

    expect(
      await screen.findAllByText(
        'Status not recognised. Check before relying on this.',
      ),
    ).toBeTruthy()
    expect(screen.queryByText('No unapplied amendments')).toBeNull()
    expect(
      document.querySelector('[data-legislation-status="unrecognised"]'),
    ).toBeTruthy()
  })

  it('never says changes not yet applied when a provision is not yet in force', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          provision: {
            ...CURRENT_PAYLOAD.provision,
            id: 'ukpga/2010/15/section/90',
            provisionLabel: 's. 90',
            labelPath: 'section/90',
            legislationStatus: 'amended_not_held',
            text: 'Wording stored for a provision not yet in force.',
            notice: 'This provision is not yet in force.',
            effectsCheckedAt: '2026-11-12T09:00:00.000Z',
            officialUrl:
              'https://www.legislation.gov.uk/ukpga/2010/15/section/90',
            canonicalUrl: '/ln/ukpga/2010/15/section/90',
          },
        }),
      ),
    )

    renderView('ukpga/2010/15/section/90')

    expect(
      await screen.findByText(/This provision is not yet in force\./),
    ).toBeTruthy()
    expect(
      screen.getByText('Check before relying on this', { selector: 'p' }),
    ).toBeTruthy()
    expect(
      screen.getByText('Wording stored for a provision not yet in force.'),
    ).toBeTruthy()
    expect(document.body.textContent).not.toContain('changes not yet applied')
  })

  it('marks a repealed provision and lists what changed it', async () => {
    renderView('ukpga/2010/15/section/40')
    await waitFor(() => {
      expect(
        screen.getAllByText('Repealed from 1 Oct 2013').length,
      ).toBeGreaterThan(0)
    })
    expect(screen.queryByText(/Check before relying on this/)).toBeNull()
    expect(screen.getByText('2 changes recorded')).toBeTruthy()
    const held = screen.getByRole('link', {
      name: 'Enterprise and Regulatory Reform Act 2013 s. 65',
    })
    expect(held.getAttribute('href')).toBe('/ln/ukpga/2013/24/section/65')
    const unheld = screen.getByRole('link', { name: 'SI 2010/2317 art. 2' })
    expect(unheld.getAttribute('href')).toBe(
      'https://www.legislation.gov.uk/uksi/2010/2317',
    )
    expect(screen.getByText(/s\. 40\(2\)-\(4\)/)).toBeTruthy()
  })

  it('renders a section heading and its subsections nested, each citable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          provision: {
            ...CURRENT_PAYLOAD.provision,
            heading: 'Direct discrimination',
            text: '',
            acquiredAt: '2026-09-06T14:49:54.709Z',
            subsections: [
              {
                label: 's. 13(1)',
                labelPath: 'section/13/1',
                href: '/ln/ukpga/2010/15/section/13/1',
                legislationStatus: 'current',
                text: 'A person (A) discriminates against another (B).',
                children: [],
              },
              {
                label: 's. 13(6)',
                labelPath: 'section/13/6',
                href: '/ln/ukpga/2010/15/section/13/6',
                legislationStatus: 'current',
                text: 'If the protected characteristic is sex—',
                children: [
                  {
                    label: 's. 13(6)(a)',
                    labelPath: 'section/13/6/a',
                    href: '/ln/ukpga/2010/15/section/13/6/a',
                    legislationStatus: 'current',
                    text: 'less favourable treatment of a woman includes…',
                    children: [],
                  },
                ],
              },
              {
                label: 's. 13(7)',
                labelPath: 'section/13/7',
                href: '/ln/ukpga/2010/15/section/13/7',
                legislationStatus: 'amended_not_held',
                text: 'The protected characteristic of marriage…',
                children: [],
              },
            ],
          },
        }),
      ),
    )

    renderView('ukpga/2010/15/section/13')

    expect(await screen.findByText('Direct discrimination')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 's. 13(1) of this provision' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 's. 13(6)(a) of this provision' }),
    ).toBeTruthy()
    expect(
      screen.getByText('A person (A) discriminates against another (B).'),
    ).toBeTruthy()
    expect(screen.getByText('Check before relying on this.')).toBeTruthy()
    expect(
      screen.getByText(/The protected characteristic of marriage/),
    ).toBeTruthy()
    expect(screen.getByText(/Retrieved 6 Sept 2026/)).toBeTruthy()
  })

  it('numbers alternative versions statutorily and names each extent', async () => {
    const version = (labelPath: string, versionNote: string, text: string) => ({
      label: 's. 1(3)',
      labelPath,
      versionNote,
      href: `/ln/ukpga/2010/15/${labelPath}`,
      legislationStatus: 'current',
      text,
      children: [
        {
          label: 's. 1(3)(a)',
          labelPath: `${labelPath === 'section/1/3' ? 'section/1/3/a' : 'section/1/3/an1'}`,
          href: '/ln/ukpga/2010/15/section/1/3/a',
          legislationStatus: 'current',
          text: 'a public authority…',
          children: [],
        },
      ],
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          provision: {
            ...CURRENT_PAYLOAD.provision,
            provisionLabel: 's. 1',
            labelPath: 'section/1',
            text: '',
            subsections: [
              version(
                'section/1/3',
                'Version for England and Wales',
                'The authorities are—',
              ),
              version(
                'section/1/3n1',
                'Version for Scotland',
                'The Scottish authorities are—',
              ),
            ],
          },
        }),
      ),
    )

    renderView('ukpga/2010/15/section/1')

    expect(await screen.findByText('Version for Scotland.')).toBeTruthy()
    expect(screen.getByText('Version for England and Wales.')).toBeTruthy()
    expect(screen.getAllByText('(3)')).toHaveLength(2)
    expect(screen.getAllByText('(a)')).toHaveLength(2)
    expect(screen.queryByText(/n1/)).toBeNull()
  })

  it('removes a repeated entry suffix from an official subsection link', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          provision: {
            ...CURRENT_PAYLOAD.provision,
            text: '',
            subsections: [
              {
                label: 'Sch. 1 para. 2(2)',
                labelPath: 'schedule/1/paragraph/2/entry-2',
                href: '/ln/ukpga/2010/15/schedule/1/paragraph/2/entry-2',
                legislationStatus: 'amended_not_held',
                text: 'Subsection wording after a recorded change.',
                children: [],
              },
            ],
          },
        }),
      ),
    )

    renderView('ukpga/2010/15/schedule/1')

    expect(
      await screen.findByText('Check before relying on this.'),
    ).toBeTruthy()
    expect(
      screen
        .getByRole('link', { name: 'Official version' })
        .getAttribute('href'),
    ).toBe(
      'https://www.legislation.gov.uk/ukpga/2010/15/schedule/1/paragraph/2',
    )
  })

  it('shows a Scottish provision notice above the text and calls the parent legislation by its type', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          provision: {
            ...CURRENT_PAYLOAD.provision,
            id: 'asp/2024/1/section/1',
            documentIdentity: 'asp/2024/1',
            title: 'Sample Scottish Act 2024',
            year: 2024,
            provisionLabel: 's. 1',
            labelPath: 'section/1',
            extent: 'S',
            versionNote:
              'Extends to Scotland only. It is not the law of England and Wales.',
            text: 'Sample Scottish provision wording.',
            officialUrl: 'https://www.legislation.gov.uk/asp/2024/1/section/1',
            sourceUrl: 'https://www.legislation.gov.uk/asp/2024/1',
            canonicalUrl: '/ln/asp/2024/1/section/1',
          },
        }),
      ),
    )

    renderView('asp/2024/1/section/1')

    expect(
      await screen.findByText('Sample Scottish provision wording.'),
    ).toBeTruthy()
    expect(screen.getByText('Act of the Scottish Parliament')).toBeTruthy()
    expect(screen.getAllByText('Scotland').length).toBeGreaterThan(1)
    expect(
      screen.getAllByText(
        'Extends to Scotland only. It is not the law of England and Wales.',
      ),
    ).toHaveLength(1)
    const warningBox = screen.getByText(
      'Extends to Scotland only. It is not the law of England and Wales.',
    )
    expect(warningBox.className).toContain('bg-warning-soft')
    expect(screen.getByText('Legislation', { selector: 'dt' })).toBeTruthy()
    expect(screen.queryByText('Act', { selector: 'dt' })).toBeNull()
  })

  it('warns when a subsection has an unrecognised status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse({
          provision: {
            ...CURRENT_PAYLOAD.provision,
            text: '',
            subsections: [
              {
                label: 's. 13(8)',
                labelPath: 'section/13/8',
                href: '/ln/ukpga/2010/15/section/13/8',
                legislationStatus: 'unrecognised',
                text: 'Wording under an unrecognised subsection status.',
                children: [],
              },
            ],
          },
        }),
      ),
    )
    renderView('ukpga/2010/15/section/13')
    expect(
      await screen.findByText(
        'Status not recognised. Check before relying on this.',
      ),
    ).toBeTruthy()
    expect(
      screen.getByText('Wording under an unrecognised subsection status.'),
    ).toBeTruthy()
  })

  it('shows a source failure with a retry instead of empty provision text', async () => {
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockRejectedValue(new Error('network down'))
    renderView('ukpga/2010/15/section/13')
    expect(
      await screen.findByText('Provision could not be loaded', undefined, {
        timeout: 3000,
      }),
    ).toBeTruthy()
    fetchMock.mockResolvedValueOnce(jsonResponse(CURRENT_PAYLOAD))
    screen.getByRole('button', { name: 'Retry' }).click()
    await waitFor(() => {
      expect(
        screen.getByText('Direct discrimination applies here.'),
      ).toBeTruthy()
    })
  })
})
