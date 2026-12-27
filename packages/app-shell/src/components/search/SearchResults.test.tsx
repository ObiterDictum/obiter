import '@obiter/test-dom'
import { describe, expect, it, mock } from 'bun:test'
import type { ReactNode } from 'react'
import { render, screen, within } from '@testing-library/react'

const routerKeys = Object.fromEntries(
  Object.keys(await import('@tanstack/react-router')).map((key) => [
    key,
    undefined,
  ]),
)
mock.module('@tanstack/react-router', () =>
  Object.assign(
    { ...routerKeys },
    {
      Link: ({
        children,
        to,
        hash,
        params,
        ...props
      }: {
        children: ReactNode
        to?: string
        hash?: string
        params?: { _splat?: string } & Record<string, string>
        [key: string]: unknown
      }) => {
        const path = (to ?? '')
          .replace(/\/\$$/, `/${params?._splat ?? ''}`)
          .replace(
            /\$([A-Za-z0-9_]+)/g,
            (_, key: string) => params?.[key] ?? '',
          )
        return (
          <a href={`${path}${hash ? `#${hash}` : ''}`} {...props}>
            {children}
          </a>
        )
      },
    },
  ),
)

const { SearchResultList } = await import('./SearchResultList')
const { SearchPreview } = await import('./SearchPreview')
const { searchResultRows } = await import('./searchResultRows')
import type {
  LegalSearchFetchResponse,
  LegalSearchResult,
  LegislationSearchResultHit,
} from './searchTypes'

const judgment: LegalSearchResult = {
  id: 'uksc-2018-24',
  title: 'Rock Advertising Ltd v MWB Business Exchange Centres Ltd',
  neutralCitation: '[2018] UKSC 24',
  court: 'uksc',
  dateDecided: '2018-05-16',
  sourceUrl: 'https://caselaw.nationalarchives.gov.uk/uksc/2018/24',
  canonicalUrl:
    '/case/rock-advertising-ltd-v-mwb-business-exchange-centres-ltd-2018-uksc-24',
  matchReason: 'body_text_match',
  snippets: [
    {
      paragraphNumber: 7,
      text: 'At common law there are no formal requirements for the validity of a simple contract.',
      matchedTerms: ['no oral modification'],
    },
  ],
}

const provision: LegislationSearchResultHit = {
  id: 'ukpga/2010/15/section/13',
  resultGroup: 'legislation',
  legislationStatus: 'current',
  title: 'Equality Act 2010',
  year: 2010,
  provisionLabel: 's. 13',
  labelPath: 'section/13',
  documentIdentity: 'ukpga/2010/15',
  extent: 'E+W+S',
  text: 'A person (A) discriminates against another (B) if, because of a protected characteristic, A treats B less favourably.',
  officialUrl: 'https://www.legislation.gov.uk/ukpga/2010/15/section/13',
  sourceUrl: 'https://www.legislation.gov.uk/ukpga/2010/15',
}

const withheld: LegislationSearchResultHit = {
  ...provision,
  id: 'ukpga/2010/15/section/80',
  labelPath: 'section/80',
  provisionLabel: 's. 80',
  legislationStatus: 'amended_not_held',
  text: 'A person must not, in the provision of a service, discriminate.',
  notice: 'Changes are recorded but not yet applied.',
  officialUrl: 'https://www.legislation.gov.uk/ukpga/2010/15/section/80',
}

function response(
  overrides: Partial<LegalSearchFetchResponse> = {},
): LegalSearchFetchResponse {
  return {
    hits: [judgment],
    groups: [{ key: 'legislation', label: 'Legislation', hits: [provision] }],
    cached: true,
    indexedCount: 0,
    skippedCount: 0,
    ...overrides,
  }
}

describe('SearchResultList provenance', () => {
  it('ends each Find Case Law result with expanded notices, but not other results', () => {
    render(
      <SearchResultList
        rows={searchResultRows(
          response({
            hits: [
              judgment,
              { ...judgment, id: 'another-judgment' },
              {
                ...judgment,
                id: 'other-source',
                sourceUrl: 'https://www.supremecourt.uk/cases/example',
              },
            ],
          }),
        )}
        selectedIndex={0}
        onSelectIndex={() => {}}
        onPreview={() => {}}
      />,
    )

    const articles = within(
      screen.getByRole('list', { name: 'Search results' }),
    ).getAllByRole('article')
    expect(articles).toHaveLength(4)
    for (const article of articles.slice(0, 2)) {
      const notices = within(article).getByLabelText(
        'Find Case Law licence notices',
      )
      expect(notices.hasAttribute('open')).toBe(true)
      expect(article.lastElementChild?.contains(notices)).toBe(true)
    }
    for (const article of articles.slice(2)) {
      expect(
        within(article).queryByLabelText('Find Case Law licence notices'),
      ).toBeNull()
    }
  })

  it('labels a stored snippet as a judgment extract with its pinpoint', () => {
    render(
      <SearchResultList
        rows={searchResultRows(response())}
        selectedIndex={0}
        onSelectIndex={() => {}}
        onPreview={() => {}}
      />,
    )

    expect(screen.getByText('Judgment extract · judgment [7]')).toBeTruthy()
    expect(screen.queryByText(/Obiter summary/)).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Open paragraph' }).getAttribute('href'),
    ).toBe(
      '/case/rock-advertising-ltd-v-mwb-business-exchange-centres-ltd-2018-uksc-24#para-7',
    )
  })

  it('does not invent a summary when the result has no extracted text', () => {
    render(
      <SearchResultList
        rows={searchResultRows(
          response({
            hits: [{ ...judgment, snippets: undefined }],
            groups: [],
          }),
        )}
        selectedIndex={0}
        onSelectIndex={() => {}}
        onPreview={() => {}}
      />,
    )

    expect(screen.getByText(/No extracted text for this result/)).toBeTruthy()
    expect(screen.queryByText(/Obiter summary/)).toBeNull()
  })

  it('shows the notice beside stored wording that needs checking', () => {
    render(
      <SearchResultList
        rows={searchResultRows(
          response({
            hits: [],
            groups: [
              { key: 'legislation', label: 'Legislation', hits: [withheld] },
            ],
          }),
        )}
        selectedIndex={0}
        onSelectIndex={() => {}}
        onPreview={() => {}}
      />,
    )

    expect(screen.getByText('Check before relying on this')).toBeTruthy()
    expect(
      screen.getByText('Changes are recorded but not yet applied.'),
    ).toBeTruthy()
    expect(
      screen.getByText(/in the provision of a service, discriminate/),
    ).toBeTruthy()
    expect(screen.queryByText(/May not be up to date/)).toBeNull()
    expect(screen.queryByLabelText('Find Case Law licence notices')).toBeNull()
    expect(screen.getByRole('note').className).toContain('wrap-anywhere')
  })

  it('shows a current provision notice and its text together in results and preview', () => {
    const currentNotice: LegislationSearchResultHit = {
      ...provision,
      notice:
        'Extends to Scotland only. It is not the law of England and Wales.',
      text: 'Provision wording for a Scottish-only rule.',
    }
    const rows = searchResultRows(
      response({
        hits: [],
        groups: [
          {
            key: 'legislation',
            label: 'Legislation',
            hits: [currentNotice],
          },
        ],
      }),
    )
    render(
      <>
        <SearchResultList
          rows={rows}
          selectedIndex={0}
          onSelectIndex={() => {}}
          onPreview={() => {}}
        />
        <SearchPreview row={rows[0]} />
      </>,
    )

    expect(screen.getAllByText(currentNotice.notice ?? '')).toHaveLength(2)
    expect(
      screen.getAllByText('Provision wording for a Scottish-only rule.'),
    ).toHaveLength(2)
    expect(screen.getAllByText('England, Wales and Scotland')).toHaveLength(2)
  })

  it('shows the API notice without adding a reason when a provision is not yet in force', () => {
    const notYetInForce: LegislationSearchResultHit = {
      ...withheld,
      notice: 'This provision is not yet in force.',
    }
    const rows = searchResultRows(
      response({
        hits: [],
        groups: [
          {
            key: 'legislation',
            label: 'Legislation',
            hits: [notYetInForce],
          },
        ],
      }),
    )
    render(
      <>
        <SearchResultList
          rows={rows}
          selectedIndex={0}
          onSelectIndex={() => {}}
          onPreview={() => {}}
        />
        <SearchPreview row={rows[0]} />
      </>,
    )

    expect(
      screen.getAllByText('This provision is not yet in force.'),
    ).toHaveLength(2)
    expect(
      screen.getAllByText(/in the provision of a service, discriminate/),
    ).toHaveLength(2)
    expect(document.body.textContent).not.toContain('changes not yet applied')
  })
})

describe('SearchPreview provenance', () => {
  it('shows the source extract and says it is not an Obiter summary', () => {
    render(<SearchPreview row={searchResultRows(response())[0]} />)

    expect(
      screen.getByText(/Extracted from the judgment, not an Obiter summary/),
    ).toBeTruthy()
    expect(
      screen.queryByText('The National Archives (Find Case Law)'),
    ).toBeNull()
    expect(screen.getAllByText('Judgment extract').length).toBeGreaterThan(0)
    const preview = screen.getByRole('region', { name: 'Result preview' })
    const notices = within(preview).getByLabelText(
      'Find Case Law licence notices',
    )
    expect(notices.hasAttribute('open')).toBe(true)
    expect(preview.lastElementChild?.contains(notices)).toBe(true)
  })

  it('starts expanded again when a different Find Case Law result is previewed', () => {
    const [first, next] = searchResultRows(
      response({ hits: [judgment, { ...judgment, id: 'another-judgment' }] }),
    )
    const { rerender } = render(<SearchPreview row={first} />)
    screen
      .getByLabelText('Find Case Law licence notices')
      .removeAttribute('open')

    rerender(<SearchPreview row={first} />)
    expect(
      screen
        .getByLabelText('Find Case Law licence notices')
        .hasAttribute('open'),
    ).toBe(false)

    rerender(<SearchPreview row={next} />)
    expect(
      screen
        .getByLabelText('Find Case Law licence notices')
        .hasAttribute('open'),
    ).toBe(true)
  })

  it('shows the legislation source and when it was checked', () => {
    render(
      <SearchPreview
        row={
          searchResultRows(
            response({
              groups: [
                {
                  key: 'legislation',
                  label: 'Legislation',
                  hits: [
                    { ...provision, effectsCheckedAt: '2026-11-12T09:00:00Z' },
                  ],
                },
              ],
            }),
          )[1]
        }
      />,
    )

    expect(screen.getByText('Legislation extract · s. 13')).toBeTruthy()
    expect(
      screen.getByText('Legislation extract · s. 13').parentElement?.className,
    ).toContain('text-muted')
    expect(
      screen.getByText(/Checked against legislation.gov.uk on 12 Nov 2026/),
    ).toBeTruthy()
    expect(screen.queryByLabelText('Find Case Law licence notices')).toBeNull()
    expect(
      screen.getByRole('link', { name: 'legislation.gov.uk' }),
    ).toBeTruthy()
  })
})

it('presents an Act result and preview with a primary reader link', () => {
  const actHit: LegislationSearchResultHit = {
    ...provision,
    id: provision.documentIdentity,
    labelPath: '',
    provisionLabel: '2010 c. 15',
    text: undefined,
    officialUrl: provision.sourceUrl,
    act: {
      status: 'in_force',
      enactmentDate: '2010-04-08',
      totalCount: 561,
      withheldCount: 116,
      outline: ['Part 1 · Socio-economic inequalities'],
    },
  }
  const rows = searchResultRows(
    response({
      hits: [],
      groups: [{ key: 'legislation', label: 'Legislation', hits: [actHit] }],
    }),
  )
  render(
    <>
      <SearchResultList
        rows={rows}
        selectedIndex={0}
        onSelectIndex={() => {}}
        onPreview={() => {}}
      />
      <SearchPreview row={rows[0]} />
    </>,
  )
  expect(
    screen.getAllByText('561 provisions · 116 to check before relying on them'),
  ).toHaveLength(2)
  expect(
    screen.getAllByText('Part 1 · Socio-economic inequalities'),
  ).toHaveLength(2)
  expect(screen.getAllByText('Royal Assent 8 Apr 2010')).toHaveLength(2)
  expect(
    screen
      .getAllByRole('link', { name: 'Read the Act' })
      .map((link) => link.getAttribute('href')),
  ).toEqual(['/ln/ukpga/2010/15', '/ln/ukpga/2010/15'])
  expect(screen.queryByText('No unapplied amendments')).toBeNull()
  expect(screen.queryByText(/No extracted provision text/)).toBeNull()
})

it('shows a warning for an Act result marked for checking without a notice', () => {
  const actHit: LegislationSearchResultHit = {
    ...provision,
    id: provision.documentIdentity,
    labelPath: '',
    provisionLabel: '2010 c. 15',
    text: undefined,
    officialUrl: provision.sourceUrl,
    legislationStatus: 'amended_not_held',
    notice: undefined,
    act: {
      status: 'in_force',
      enactmentDate: '2010-04-08',
      totalCount: 561,
      withheldCount: 0,
      outline: [],
    },
  }
  const rows = searchResultRows(
    response({
      hits: [],
      groups: [{ key: 'legislation', label: 'Legislation', hits: [actHit] }],
    }),
  )
  render(
    <>
      <SearchResultList
        rows={rows}
        selectedIndex={0}
        onSelectIndex={() => {}}
        onPreview={() => {}}
      />
      <SearchPreview row={rows[0]} />
    </>,
  )

  expect(screen.getAllByText('Check before relying on this')).toHaveLength(2)
  expect(screen.queryByText(/to check before relying on them/)).toBeNull()
})

it('shows an Act notice above its details even when no Act summary is served', () => {
  const actHit: LegislationSearchResultHit = {
    ...provision,
    id: provision.documentIdentity,
    labelPath: '',
    provisionLabel: '2010 c. 15',
    text: undefined,
    officialUrl: provision.sourceUrl,
    notice: 'None of this Act is in force yet',
  }
  const rows = searchResultRows(
    response({
      hits: [],
      groups: [{ key: 'legislation', label: 'Legislation', hits: [actHit] }],
    }),
  )
  render(
    <>
      <SearchResultList
        rows={rows}
        selectedIndex={0}
        onSelectIndex={() => {}}
        onPreview={() => {}}
      />
      <SearchPreview row={rows[0]} />
    </>,
  )

  expect(screen.getAllByText('None of this Act is in force yet')).toHaveLength(
    2,
  )
})

it('calls a statutory instrument made, names its type, and links to the legislation', () => {
  const actHit: LegislationSearchResultHit = {
    ...provision,
    id: 'uksi/2024/1',
    documentIdentity: 'uksi/2024/1',
    title: 'Sample Statutory Instrument 2024',
    year: 2024,
    provisionLabel: '2024 No. 1',
    labelPath: '',
    text: undefined,
    officialUrl: 'https://www.legislation.gov.uk/uksi/2024/1',
    sourceUrl: 'https://www.legislation.gov.uk/uksi/2024/1',
    act: {
      status: 'in_force',
      enactmentDate: '2024-01-02',
      totalCount: 3,
      withheldCount: 0,
      outline: [],
    },
  }
  const rows = searchResultRows(
    response({
      hits: [],
      groups: [{ key: 'legislation', label: 'Legislation', hits: [actHit] }],
    }),
  )
  render(
    <>
      <SearchResultList
        rows={rows}
        selectedIndex={0}
        onSelectIndex={() => {}}
        onPreview={() => {}}
      />
      <SearchPreview row={rows[0]} />
    </>,
  )

  expect(screen.getByText('UK Statutory Instrument')).toBeTruthy()
  expect(screen.getAllByText('Made 2 Jan 2024')).toHaveLength(2)
  expect(
    screen.getAllByRole('link', { name: 'Read the legislation' }),
  ).toHaveLength(2)
  expect(screen.queryByText('Read the Act')).toBeNull()
  expect(screen.queryByText(/Royal Assent/)).toBeNull()
})

it('calls a Measure approved and links to the Measure', () => {
  const actHit: LegislationSearchResultHit = {
    ...provision,
    id: 'mwa/2011/1',
    documentIdentity: 'mwa/2011/1',
    title: 'Sample Measure 2011',
    year: 2011,
    provisionLabel: '2011 nawm 1',
    labelPath: '',
    text: undefined,
    officialUrl: 'https://www.legislation.gov.uk/mwa/2011/1',
    sourceUrl: 'https://www.legislation.gov.uk/mwa/2011/1',
    act: {
      status: 'in_force',
      enactmentDate: '2011-05-10',
      totalCount: 2,
      withheldCount: 0,
      outline: [],
    },
  }
  const rows = searchResultRows(
    response({
      hits: [],
      groups: [{ key: 'legislation', label: 'Legislation', hits: [actHit] }],
    }),
  )
  render(
    <>
      <SearchResultList
        rows={rows}
        selectedIndex={0}
        onSelectIndex={() => {}}
        onPreview={() => {}}
      />
      <SearchPreview row={rows[0]} />
    </>,
  )

  expect(
    screen.getByText('Measure of the National Assembly for Wales'),
  ).toBeTruthy()
  expect(screen.getAllByText('Approved 10 May 2011')).toHaveLength(2)
  expect(
    screen.getAllByRole('link', { name: 'Read the Measure' }),
  ).toHaveLength(2)
  expect(screen.queryByText('Read the Act')).toBeNull()
  expect(screen.queryByText(/Royal Assent/)).toBeNull()
})

function renderedAfter(first: Element, second: Element) {
  return Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  )
}

describe('legislation extent notices in search', () => {
  const scottishNotice =
    'Extends to Scotland only. It is not the law of England and Wales.'
  const scottishProvision: LegislationSearchResultHit = {
    ...provision,
    id: 'asp/2024/1/section/1',
    documentIdentity: 'asp/2024/1',
    title: 'Sample Scottish Act 2024',
    provisionLabel: 's. 1',
    labelPath: 'section/1',
    extent: 'S',
    notice: undefined,
    text: 'Sample Scottish provision wording.',
  }

  function renderLegislation(hit: LegislationSearchResultHit) {
    const rows = searchResultRows(
      response({
        hits: [],
        groups: [{ key: 'legislation', label: 'Legislation', hits: [hit] }],
      }),
    )
    render(
      <>
        <SearchResultList
          rows={rows}
          selectedIndex={0}
          onSelectIndex={() => {}}
          onPreview={() => {}}
        />
        <SearchPreview row={rows[0]} />
      </>,
    )
  }

  it('shows the shared extent warning in results and preview even without a response notice', () => {
    renderLegislation(scottishProvision)
    expect(screen.getAllByText(scottishNotice)).toHaveLength(2)

    const article = screen.getByRole('article')
    expect(
      renderedAfter(
        within(article).getByText(scottishNotice),
        within(article).getByText('No unapplied amendments'),
      ),
    ).toBe(true)
    const preview = screen.getByRole('region', { name: 'Result preview' })
    expect(
      renderedAfter(
        within(preview).getByText(scottishNotice),
        within(preview).getByText('No unapplied amendments'),
      ),
    ).toBe(true)
  })

  it('warns for a Welsh Act or Measure whose extent includes England', () => {
    renderLegislation({
      ...scottishProvision,
      id: 'mwa/2011/1/section/1',
      documentIdentity: 'mwa/2011/1',
      title: 'Sample Measure 2011',
      extent: 'E',
    })
    expect(
      screen.getAllByText(
        'Check whether this applies only in relation to Wales.',
      ),
    ).toHaveLength(2)
  })

  it('shows the extent notice once when the response notice already says the same thing', () => {
    renderLegislation({ ...scottishProvision, notice: scottishNotice })
    expect(screen.getAllByText(scottishNotice)).toHaveLength(2)
  })

  it('shows the extent notice before a different response notice', () => {
    const responseNotice = 'This provision is not yet in force.'
    renderLegislation({ ...scottishProvision, notice: responseNotice })
    expect(screen.getAllByText(scottishNotice)).toHaveLength(2)
    expect(screen.getAllByText(responseNotice)).toHaveLength(2)
    const article = screen.getByRole('article')
    expect(
      renderedAfter(
        within(article).getByText(scottishNotice),
        within(article).getByText(responseNotice),
      ),
    ).toBe(true)
    const preview = screen.getByRole('region', { name: 'Result preview' })
    expect(
      renderedAfter(
        within(preview).getByText(scottishNotice),
        within(preview).getByText(responseNotice),
      ),
    ).toBe(true)
  })

  it('shows an extent warning for an Act result with no response notice', () => {
    renderLegislation({
      ...provision,
      id: 'mwa/2011/1',
      documentIdentity: 'mwa/2011/1',
      title: 'Sample Measure 2011',
      provisionLabel: '2011 nawm 1',
      labelPath: '',
      extent: 'E',
      notice: undefined,
      text: undefined,
    })
    expect(
      screen.getAllByText(
        'Check whether this applies only in relation to Wales.',
      ),
    ).toHaveLength(2)
  })

  it('uses a singular checking label when one provision needs checking', () => {
    renderLegislation({
      ...provision,
      id: 'ukpga/2010/15',
      provisionLabel: '2010 c. 15',
      labelPath: '',
      text: undefined,
      notice: undefined,
      act: {
        status: 'in_force',
        enactmentDate: '2010-04-08',
        totalCount: 1,
        withheldCount: 1,
        outline: [],
      },
    })
    expect(
      screen.getAllByText('1 provision · 1 to check before relying on it'),
    ).toHaveLength(2)
    expect(screen.queryByText(/to check before relying on them/)).toBeNull()
  })
})
