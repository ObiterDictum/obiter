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

test('acceptsGzip / negotiateEncoding — RFC 9110 Accept-Encoding', async (t) => {
  await t.test('accepts a plain gzip token', () => {
    assert.equal(acceptsGzip('gzip'), true)
    assert.deepEqual(negotiateEncoding('gzip'), {
      br: false,
      gzip: true,
      identity: true,
    })
  })

  await t.test('is case-insensitive', () => {
    assert.equal(acceptsGzip('GZIP'), true)
    assert.equal(acceptsGzip('GzIp;Q=1.0'), true)
  })

  await t.test('accepts a positive fractional quality', () => {
    assert.equal(acceptsGzip('gzip;q=0.5'), true)
    assert.equal(acceptsGzip('br, gzip;q=1.0'), true)
    assert.equal(acceptsGzip('gzip;q=0.001'), true)
  })

  await t.test('tolerates whitespace around tokens and parameters', () => {
    assert.equal(acceptsGzip(' gzip '), true)
    assert.equal(acceptsGzip('gzip ; q=1'), true)
    assert.equal(acceptsGzip('br , gzip ; q=0.8'), true)
  })

  await t.test('honours an explicit q=0 refusal', () => {
    assert.equal(acceptsGzip('gzip;q=0'), false)
    assert.deepEqual(negotiateEncoding('gzip;q=0'), {
      br: false,
      gzip: false,
      identity: true,
    })
    assert.equal(acceptsGzip('gzip ;q=0'), false)
    assert.equal(acceptsGzip('gzip;q=0.000'), false)
  })

  await t.test('a wildcard makes gzip acceptable', () => {
    assert.equal(acceptsGzip('*'), true)
    assert.equal(acceptsGzip('br, *'), true)
  })

  await t.test('wildcard exclusion loses to an explicit gzip entry', () => {
    assert.equal(acceptsGzip('gzip;q=0, *'), false)
    assert.deepEqual(negotiateEncoding('gzip;q=0, *'), {
      br: true,
      gzip: false,
      identity: true,
    })
    assert.equal(acceptsGzip('*;q=0, gzip'), true)
  })

  await t.test('*;q=0 excludes identity unless it is named', () => {
    assert.deepEqual(negotiateEncoding('*;q=0'), {
      br: false,
      gzip: false,
      identity: false,
    })
    assert.deepEqual(negotiateEncoding('*;q=0, identity'), {
      br: false,
      gzip: false,
      identity: true,
    })
  })

  await t.test(
    'identity;q=0 with gzip not offered leaves nothing acceptable',
    () => {
      assert.deepEqual(negotiateEncoding('identity;q=0'), {
        br: false,
        gzip: false,
        identity: false,
      })
    },
  )

  await t.test('refusing br and gzip still leaves identity acceptable', () => {
    assert.deepEqual(negotiateEncoding('br;q=0, gzip;q=0'), {
      br: false,
      gzip: false,
      identity: true,
    })
    assert.equal(acceptsGzip('br;q=0, gzip;q=0'), false)
  })

  await t.test('an absent header leaves identity acceptable', () => {
    assert.deepEqual(negotiateEncoding(undefined), {
      br: false,
      gzip: false,
      identity: true,
    })
    assert.deepEqual(negotiateEncoding(null), {
      br: false,
      gzip: false,
      identity: true,
    })
  })

  await t.test('an empty field value means no content coding', () => {
    assert.deepEqual(negotiateEncoding(''), {
      br: false,
      gzip: false,
      identity: true,
    })
    assert.equal(acceptsGzip(''), false)
  })

  await t.test('malformed q values are conservatively refused', () => {
    assert.equal(acceptsGzip('gzip;q=abc'), false)
    assert.equal(acceptsGzip('gzip;q='), false)
    assert.equal(acceptsGzip('gzip;q=2'), false)
    assert.equal(acceptsGzip('gzip;q=1.0001'), false)
    assert.deepEqual(negotiateEncoding('gzip;q=abc'), {
      br: false,
      gzip: false,
      identity: true,
    })
  })

  await t.test('a repeated coding keeps its first quality value', () => {
    assert.deepEqual(negotiateEncoding('gzip;q=0, gzip;q=1'), {
      br: false,
      gzip: false,
      identity: true,
    })
    assert.equal(acceptsGzip('gzip;q=1, gzip;q=0'), true)
  })

  await t.test('an unlisted coding is unacceptable without a wildcard', () => {
    assert.deepEqual(negotiateEncoding('br, deflate'), {
      br: true,
      gzip: false,
      identity: true,
    })
    assert.deepEqual(negotiateEncoding('deflate, zstd'), {
      br: false,
      gzip: false,
      identity: true,
    })
  })
})

test('compressible extensions exclude fonts and images', () => {
  assert.ok(COMPRESSIBLE_EXTENSIONS.has('.css'))
  assert.ok(!COMPRESSIBLE_EXTENSIONS.has('.woff2'))
  assert.ok(!COMPRESSIBLE_EXTENSIONS.has('.png'))
})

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
