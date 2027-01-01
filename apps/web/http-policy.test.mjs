import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  COMPRESSIBLE_EXTENSIONS,
  IMMUTABLE_CACHE_CONTROL,
  REVALIDATE_CACHE_CONTROL,
  WEB_CONTENT_SECURITY_POLICY,
  acceptsGzip,
  cacheControlFor,
  cacheControlRank,
  mergeVary,
  negotiateEncoding,
  strictestCacheControl,
} from './http-policy.mjs'

test('cache and header helpers', async (t) => {
  await t.test(
    'cacheControlFor is immutable only for recorded hashed files',
    () => {
      assert.equal(cacheControlFor(true), IMMUTABLE_CACHE_CONTROL)
      assert.equal(cacheControlFor(false), REVALIDATE_CACHE_CONTROL)
      assert.match(IMMUTABLE_CACHE_CONTROL, /immutable/)
    },
  )

  await t.test('mergeVary unions tokens case-insensitively', () => {
    assert.equal(
      mergeVary('Cookie', 'Accept-Encoding'),
      'Cookie, Accept-Encoding',
    )
    assert.equal(
      mergeVary('cookie, Accept-Encoding', 'accept-encoding'),
      'cookie, Accept-Encoding',
    )
    assert.equal(mergeVary(undefined, 'Accept-Encoding'), 'Accept-Encoding')
    assert.equal(mergeVary('Cookie', undefined), 'Cookie')
    assert.equal(mergeVary(undefined, undefined), '')
  })

  await t.test('cacheControlRank orders restrictiveness', () => {
    assert.ok(cacheControlRank('no-store') > cacheControlRank('private'))
    assert.ok(
      cacheControlRank('private') > cacheControlRank('public, max-age=60'),
    )
    assert.ok(cacheControlRank('no-cache') > cacheControlRank('private'))
  })

  await t.test(
    'strictestCacheControl never weakens a private/no-store policy',
    () => {
      assert.match(
        strictestCacheControl('no-store', 'private, no-store'),
        /no-store/,
      )
      assert.equal(
        strictestCacheControl(
          'private, max-age=60',
          'public, max-age=31536000, immutable',
        ),
        'private, max-age=60',
      )
      assert.equal(
        strictestCacheControl(undefined, 'private, no-store'),
        'private, no-store',
      )
    },
  )
})

test('WEB_CONTENT_SECURITY_POLICY hardens the web shell without breaking runtime features', () => {
  const directives = new Map(
    WEB_CONTENT_SECURITY_POLICY.split(';').map((entry) => {
      const trimmed = entry.trim()
      const space = trimmed.indexOf(' ')
      return space === -1
        ? [trimmed, '']
        : [trimmed.slice(0, space), trimmed.slice(space + 1)]
    }),
  )

  assert.equal(directives.get('default-src'), "'self'")
  assert.equal(directives.get('base-uri'), "'self'")
  assert.equal(directives.get('form-action'), "'self'")
  assert.equal(directives.get('object-src'), "'none'")
  assert.equal(directives.has('frame-ancestors'), false)

  const scriptSrc = directives.get('script-src') ?? ''
  assert.match(scriptSrc, /'self'/)
  assert.match(scriptSrc, /'wasm-unsafe-eval'/)
  assert.match(scriptSrc, /https:\/\/challenges\.cloudflare\.com/)

  assert.equal(
    directives.get('img-src'),
    "'self' data: blob: https://assets.caselaw.nationalarchives.gov.uk",
  )
  assert.match(directives.get('worker-src') ?? '', /'self'/)
  assert.match(directives.get('worker-src') ?? '', /blob:/)
  assert.match(directives.get('font-src') ?? '', /'self'/)
  assert.match(directives.get('connect-src') ?? '', /'self'/)
  assert.match(directives.get('connect-src') ?? '', /blob:/)
  assert.match(
    directives.get('frame-src') ?? '',
    /https:\/\/challenges\.cloudflare\.com/,
  )

  const rootSource = readFileSync(
    join(import.meta.dirname, 'src', 'routes', '__root.tsx'),
    'utf8',
  )
  assert.match(rootSource, /WEB_CONTENT_SECURITY_POLICY/)
})
