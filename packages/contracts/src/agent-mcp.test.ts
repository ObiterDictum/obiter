import { describe, expect, it } from 'bun:test'
import {
  organisationMcpServerCreateRequestSchema,
  organisationMcpServerResponseSchema,
  organisationMcpServerSchema,
  organisationMcpServerUpdateRequestSchema,
} from './agent-mcp'

const timestamp = '2026-11-04T09:30:00.000Z'

const server = {
  slug: 'research',
  transport: 'http',
  endpointUrl: 'https://tools.example/mcp',
  authKind: 'none',
  authHeaderName: null,
  allowMatterData: false,
  writePolicy: 'supervised',
  enabled: true,
}

const responseServer = {
  ...server,
  id: 'mcp_1',
  hasSecret: false,
  updatedAt: timestamp,
}

describe('MCP endpoint URLs', () => {
  it('rejects embedded credentials and raw control characters on create', () => {
    for (const endpointUrl of [
      'https://user:pass@tools.example/mcp',
      'https://tools.example/mcp\rpath',
      'https://tools.example/mcp\npath',
      'https://tools.example/mcp\tpath',
      'https://tools.example/mcp\u0085path',
    ]) {
      expect(
        organisationMcpServerCreateRequestSchema.safeParse({
          ...server,
          endpointUrl,
        }).success,
      ).toBe(false)
    }
    expect(
      organisationMcpServerCreateRequestSchema.safeParse(server).success,
    ).toBe(true)
  })

  it('rejects embedded credentials and raw control characters in responses', () => {
    for (const endpointUrl of [
      'https://user:pass@tools.example/mcp',
      'https://tools.example/mcp\rpath',
      'https://tools.example/mcp\npath',
      'https://tools.example/mcp\tpath',
    ]) {
      expect(
        organisationMcpServerSchema.safeParse({
          ...responseServer,
          endpointUrl,
        }).success,
      ).toBe(false)
      expect(
        organisationMcpServerResponseSchema.safeParse({
          server: { ...responseServer, endpointUrl },
        }).success,
      ).toBe(false)
    }
    expect(organisationMcpServerSchema.safeParse(responseServer).success).toBe(
      true,
    )
  })
})

describe('MCP secrets used as HTTP header values', () => {
  it('rejects controls, edge whitespace, and Unicode outside the ByteString range', () => {
    for (const secret of [
      ' leading-secret-value',
      'trailing-secret-value ',
      '\tleading-tab-secret',
      'trailing-tab-secret\t',
      'secret\rwith-cr',
      'secret\nwith-lf',
      'secret\u0000with-nul',
      'secret\u0001with-control',
      'secret\u007fwith-delete',
      'secret\u0100with-unicode',
      'secret-😀-value',
    ]) {
      expect(
        organisationMcpServerCreateRequestSchema.safeParse({
          ...server,
          authKind: 'bearer',
          secret,
        }).success,
      ).toBe(false)
      expect(
        organisationMcpServerUpdateRequestSchema.safeParse({ secret }).success,
      ).toBe(false)
    }
  })
})
