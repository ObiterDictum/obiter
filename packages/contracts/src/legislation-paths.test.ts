import { describe, expect, it } from 'bun:test'
import {
  encodeLegislationPath,
  parseLegislationActPath,
  parseLegislationProvisionPath,
} from './legislation-paths'

describe('legislation provision paths', () => {
  it('parses Acts before 1963, which legislation.gov.uk addresses by regnal year', () => {
    expect(parseLegislationActPath('/ln/ukpga/Geo5/15-16/20')).toEqual({
      documentIdentity: 'ukpga/Geo5/15-16/20',
    })
    expect(parseLegislationActPath('ukpga/Edw8and1Geo6/1/6')).toEqual({
      documentIdentity: 'ukpga/Edw8and1Geo6/1/6',
    })
    expect(
      parseLegislationProvisionPath('/ln/ukpga/Vict/56-57/71/section/14'),
    ).toEqual({
      documentIdentity: 'ukpga/Vict/56-57/71',
      labelPath: 'section/14',
      provisionId: 'ukpga/Vict/56-57/71/section/14',
    })
    expect(parseLegislationProvisionPath('/ln/ukpga/Geo5/15-16/20')).toBeNull()
    expect(
      parseLegislationActPath('/ln/ukpga/Geo5/15-16/20/section/1'),
    ).toBeNull()
    expect(parseLegislationActPath('/ln/ukpga/geo5/15-16/20')).toBeNull()
    expect(parseLegislationActPath('/ln/ukpga/Geo5/c.20/20')).toBeNull()
  })

  it('rejects act-only paths and malformed provision identities', () => {
    expect(parseLegislationProvisionPath('/ln/ukpga/2010/15')).toBeNull()
    expect(parseLegislationProvisionPath('/ln/not-an-id')).toBeNull()
    expect(
      parseLegislationProvisionPath('/ln/unknown/2020/1/section/1'),
    ).toBeNull()
  })

  it.each([
    ['ukpga', '2010', '15'],
    ['asp', '2024', '1'],
    ['asc', '2024', '1'],
    ['anaw', '2006', '1'],
    ['mwa', '2011', '1'],
    ['nia', '2011', '5'],
    ['nisi', '1996', '1919'],
    ['uksi', '1998', '3132'],
  ] as const)('parses an Act path for %s', (type, year, number) => {
    const identity = `${type}/${year}/${number}`
    expect(parseLegislationActPath(`/ln/${identity}`)).toEqual({
      documentIdentity: identity,
    })
    expect(parseLegislationProvisionPath(`/ln/${identity}/section/1`)).toEqual({
      documentIdentity: identity,
      labelPath: 'section/1',
      provisionId: `${identity}/section/1`,
    })
  })

  it('parses every provision path shape used by the new types', () => {
    for (const { path, documentIdentity, labelPath } of [
      {
        path: '/ln/uksi/1998/3132/rule/31.16/3/a',
        documentIdentity: 'uksi/1998/3132',
        labelPath: 'rule/31.16/3/a',
      },
      {
        path: '/ln/uksi/1998/3132/part/54/paragraph/54.1A',
        documentIdentity: 'uksi/1998/3132',
        labelPath: 'part/54/paragraph/54.1A',
      },
      {
        path: '/ln/nisi/1996/1919/article/130/1',
        documentIdentity: 'nisi/1996/1919',
        labelPath: 'article/130/1',
      },
      {
        path: '/ln/asp/2024/1/section/110/scotland',
        documentIdentity: 'asp/2024/1',
        labelPath: 'section/110/scotland',
      },
      {
        path: '/ln/asc/2024/1/section/63/england+wales',
        documentIdentity: 'asc/2024/1',
        labelPath: 'section/63/england+wales',
      },
      {
        path: '/ln/ukpga/2010/15/schedule/1/paragraph/2/entry-2',
        documentIdentity: 'ukpga/2010/15',
        labelPath: 'schedule/1/paragraph/2/entry-2',
      },
    ] as const) {
      expect(parseLegislationProvisionPath(path)).toEqual({
        documentIdentity,
        labelPath,
        provisionId: `${documentIdentity}/${labelPath}`,
      })
    }
  })

  it('refuses dot segments, encoded slashes and query delimiters in legislation paths', () => {
    for (const path of [
      '/ln/ukpga/2010/15/..%2f..%2fzzprobe',
      '/ln/ukpga/2010/15/../..',
      '/ln/ukpga/2010/15/./section/1',
      '/ln/ukpga/2010/15/section/%2e%2e',
      '/ln/asp/2024/1/section/%3F',
      '/ln/uksi/1998/3132/rule/%2F1',
      '/ln/nisi/1996/1919/article/%23x',
    ]) {
      expect(parseLegislationActPath(path), path).toBeNull()
      expect(parseLegislationProvisionPath(path), path).toBeNull()
    }
  })

  it('encodes every segment of a legislation request path', () => {
    expect(
      encodeLegislationPath('uksi/1998/3132/section/63/england+wales'),
    ).toBe('uksi/1998/3132/section/63/england%2Bwales')
    expect(encodeLegislationPath('ukpga/2025/1 A')).toBe('ukpga/2025/1%20A')
  })
})
