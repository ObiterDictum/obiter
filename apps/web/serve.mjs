import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import {
  brotliCompressSync,
  constants as zlibConstants,
  createBrotliCompress,
  createGzip,
  gzipSync,
} from 'node:zlib'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { basename, dirname, join } from 'node:path'
import { verifyArtifactIntegrity } from './build-provenance.mjs'
import {
  CASE_LAW_ROBOTS,
  COMPRESSIBLE_EXTENSIONS,
  cacheControlFor,
  isCaseLawPath,
  mergeVary,
  negotiateEncoding,
  strictestCacheControl,
} from './http-policy.mjs'

export const DEFAULT_PORT = 3000
export const DEFAULT_HOST = '0.0.0.0'

export function parsePort(raw, fallback = DEFAULT_PORT) {
  if (raw === undefined || raw === null || raw === '') return fallback
  if (!/^[0-9]+$/.test(String(raw))) return fallback
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535)
    return fallback
  return parsed
}

export function resolveBaseUrl(webOrigin, hostHeader) {
  if (webOrigin) {
    try {
      const parsed = new URL(webOrigin)
      return `${parsed.protocol}//${parsed.host}`
    } catch {}
  }
  return hostHeader ? `http://${hostHeader}` : `http://${DEFAULT_HOST}`
}

const MIME = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
}

const compressedCache = new Map()
const COMPRESSED_CACHE_LIMIT = 128

function compressAsset(key, body, encoding) {
  const cacheKey = `${encoding}\0${key}`
  const cached = compressedCache.get(cacheKey)
  if (cached !== undefined) {
    compressedCache.delete(cacheKey)
    compressedCache.set(cacheKey, cached)
    return cached
  }
  const compressed =
    encoding === 'br'
      ? brotliCompressSync(body, {
          params: {
            [zlibConstants.BROTLI_PARAM_QUALITY]: 6,
            [zlibConstants.BROTLI_PARAM_SIZE_HINT]: body.length,
          },
        })
      : gzipSync(body)
  if (compressedCache.size >= COMPRESSED_CACHE_LIMIT) {
    compressedCache.delete(compressedCache.keys().next().value)
  }
  compressedCache.set(cacheKey, compressed)
  return compressed
}

export function applyResponseHeaders(
  res,
  webRes,
  extraHeaders,
  { dropContentLength = false } = {},
) {
  const setCookies =
    typeof webRes.headers.getSetCookie === 'function'
      ? webRes.headers.getSetCookie()
      : []
  const cookieHeader = webRes.headers.get('set-cookie')
  const cookies =
    setCookies.length > 0 ? setCookies : cookieHeader ? [cookieHeader] : []

  if (cookies.length > 0) {
    res.setHeader('set-cookie', cookies)
  }

  webRes.headers.forEach((value, key) => {
    const lower = key.toLowerCase()
    if (lower === 'set-cookie') return
    if (dropContentLength && lower === 'content-length') return
    res.setHeader(key, value)
  })

  for (const [key, value] of Object.entries(extraHeaders ?? {})) {
    if (value === undefined) continue
    const lower = key.toLowerCase()
    if (lower === 'vary') {
      res.setHeader('vary', mergeVary(res.getHeader?.('vary'), value))
      continue
    }
    if (lower === 'cache-control') {
      res.setHeader(
        'cache-control',
        strictestCacheControl(res.getHeader?.('cache-control'), value),
      )
      continue
    }
    if (lower === 'content-encoding' && res.getHeader?.('content-encoding')) {
      continue
    }
    res.setHeader(key, value)
  }

  res.writeHead(webRes.status, webRes.statusText)
  return res
}

export function streamResponse(res, webRes, { compress = false } = {}) {
  if (!webRes.body) {
    res.end()
    return Promise.resolve()
  }
  const nodeStream = Readable.fromWeb(webRes.body)
  if (compress === 'br') {
    return pipeline(
      nodeStream,
      createBrotliCompress({
        params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 },
      }),
      res,
      { end: true },
    )
  }
  if (compress === true || compress === 'gzip') {
    return pipeline(nodeStream, createGzip(), res, { end: true })
  }
  return pipeline(nodeStream, res, { end: true })
}

export function createRequestHandler(
  handle,
  { clientDir, webOrigin, immutableAssets, buildProvenance, buildVersion } = {},
) {
  return async (req, res) => {
    const base = resolveBaseUrl(
      webOrigin ?? process.env.OBITER_WEB_ORIGIN,
      req.headers.host,
    )
    let url
    try {
      url = new URL(req.url, base)
    } catch {
      res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('Bad Request\n')
      return
    }

    if (isCaseLawPath(url.pathname)) {
      res.setHeader('X-Robots-Tag', CASE_LAW_ROBOTS)
    }

    const accepted = negotiateEncoding(req.headers['accept-encoding'])
    if (!accepted.br && !accepted.gzip && !accepted.identity) {
      res.writeHead(406, {
        'content-type': 'text/plain; charset=utf-8',
        vary: 'Accept-Encoding',
      })
      res.end('Not Acceptable\n')
      return
    }

    try {
      if (url.pathname === '/.well-known/obiter-build' && buildProvenance) {
        const body = JSON.stringify(buildProvenance)
        const provenanceRes = new Response(body, {
          headers: { 'content-type': 'application/json' },
        })
        applyResponseHeaders(res, provenanceRes, {
          'cache-control': 'private, no-store',
          'content-length': String(Buffer.byteLength(body)),
        })
        await streamResponse(res, provenanceRes)
        return
      }

      if (url.pathname === '/.well-known/obiter-version' && buildVersion) {
        const body = JSON.stringify({ build: buildVersion })
        const versionRes = new Response(body, {
          headers: { 'content-type': 'application/json' },
        })
        applyResponseHeaders(res, versionRes, {
          'cache-control': 'no-store',
          'content-length': String(Buffer.byteLength(body)),
        })
        await streamResponse(res, versionRes)
        return
      }

      if (
        clientDir &&
        (url.pathname.startsWith('/assets/') || url.pathname === '/robots.txt')
      ) {
        const staticRes = await serveStatic(
          url.pathname,
          clientDir,
          accepted,
          immutableAssets,
        )
        if (staticRes) {
          applyResponseHeaders(res, staticRes)
          await streamResponse(res, staticRes)
          return
        }
      }

      const headers = nodeRequestHeaders(req)
      const webReq = new Request(url, { method: req.method, headers })
      const webRes = await handle(webReq)
      const isHtml = (webRes.headers.get('content-type') ?? '').includes(
        'text/html',
      )
      const alreadyEncoded = webRes.headers.has('content-encoding')
      const wantCompressed = !alreadyEncoded && (isHtml || !accepted.identity)
      const encoding = wantCompressed
        ? accepted.br
          ? 'br'
          : accepted.gzip
            ? 'gzip'
            : false
        : false
      applyResponseHeaders(
        res,
        webRes,
        {
          'cache-control': 'private, no-store',
          vary: 'Accept-Encoding',
          ...(encoding ? { 'content-encoding': encoding } : {}),
        },
        { dropContentLength: true },
      )
      await streamResponse(res, webRes, { compress: encoding })
    } catch (error) {
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
      }
      res.end('Internal Server Error\n')
      console.error('[serve] request failed:', error)
    }
  }
}

function nodeRequestHeaders(req) {
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) value.forEach((v) => headers.append(key, v))
    else if (value != null) headers.set(key, value)
  }
  return headers
}

const staticBodyCache = new Map()
const STATIC_BODY_CACHE_LIMIT = 256

function rememberStatic(key, value) {
  if (staticBodyCache.size >= STATIC_BODY_CACHE_LIMIT) {
    staticBodyCache.delete(staticBodyCache.keys().next().value)
  }
  staticBodyCache.set(key, value)
  return value
}

async function serveStatic(pathname, clientDir, accepted, immutableAssets) {
  if (pathname.includes('..') || pathname.includes('\0')) return null
  const filePath = join(clientDir, pathname)
  let info
  try {
    info = await stat(filePath)
    if (!info.isFile()) return null
  } catch {
    return null
  }
  const ext = filePath.slice(filePath.lastIndexOf('.')).toLowerCase()
  const hashed = immutableAssets?.has(basename(filePath)) ?? false
  const compressible = COMPRESSIBLE_EXTENSIONS.has(ext)
  const encoding =
    accepted.br && (compressible || !accepted.identity)
      ? 'br'
      : accepted.gzip && (compressible || !accepted.identity)
        ? 'gzip'
        : null
  const cacheKey = `${filePath}\0${info.size}\0${info.mtimeMs}\0${encoding ?? 'raw'}`
  const cached = staticBodyCache.get(cacheKey)
  if (cached !== undefined) {
    return new Response(cached.bytes, { headers: cached.headers })
  }
  let body
  try {
    body = await readFile(filePath)
  } catch {
    return null
  }
  const headers = {
    'content-type': MIME[ext] ?? 'application/octet-stream',
    'cache-control': cacheControlFor(hashed),
    vary: 'Accept-Encoding',
  }
  if (encoding) {
    const compressed = compressAsset(
      `${filePath}\0${info.size}\0${info.mtimeMs}`,
      body,
      encoding,
    )
    const responseHeaders = {
      ...headers,
      'content-encoding': encoding,
      'content-length': String(compressed.length),
    }
    rememberStatic(cacheKey, { bytes: compressed, headers: responseHeaders })
    return new Response(compressed, { headers: responseHeaders })
  }
  const responseHeaders = {
    ...headers,
    'content-length': String(body.length),
  }
  rememberStatic(cacheKey, { bytes: body, headers: responseHeaders })
  return new Response(body, { headers: responseHeaders })
}

export async function start() {
  const __dirname = dirname(fileURLToPath(import.meta.url))
  const serverModulePath = join(__dirname, 'dist', 'server', 'server.js')
  const distDir = join(__dirname, 'dist')

  let marker = null
  try {
    marker = await verifyArtifactIntegrity(distDir)
  } catch (error) {
    if (await hasMarker(distDir)) throw error
    console.warn(
      `[obiter-web] no build provenance in ${distDir}: ${error.message}`,
    )
  }

  const handlerModule = await import(pathToFileURL(serverModulePath).href)
  const handle = handlerModule.default?.fetch ?? handlerModule.fetch
  if (typeof handle !== 'function') {
    throw new Error(
      `Expected the built server module to export a fetch handler. Loaded: ${serverModulePath}`,
    )
  }

  const clientDir = join(distDir, 'client')
  const port = parsePort(process.env.PORT)
  const host = process.env.HOST ?? DEFAULT_HOST

  if (
    process.env.PORT !== undefined &&
    String(process.env.PORT) !== String(port)
  ) {
    console.warn(
      `[obiter-web] invalid PORT="${process.env.PORT}", falling back to ${port}`,
    )
  }

  const requestHandler = createRequestHandler(handle, {
    clientDir,
    immutableAssets: new Set(marker?.hashedAssets ?? []),
    buildVersion: marker?.commit ?? null,
    buildProvenance:
      process.env.OBITER_BUILD_PROVENANCE === '1' && marker ? marker : null,
  })
  const server = createServer(requestHandler)

  server.listen(port, host, () => {
    console.log(`[obiter-web] listening on http://${host}:${port}`)
  })
  return server
}

async function hasMarker(distDir) {
  try {
    await stat(join(distDir, '.obiter-build.json'))
    return true
  } catch {
    return false
  }
}

import { pathToFileURL as _pathToFileURL } from 'node:url'
const invokedScript = process.argv[1]
const isMain =
  invokedScript && _pathToFileURL(invokedScript).href === import.meta.url
if (isMain) {
  start().catch((error) => {
    console.error('[obiter-web] failed to start:', error)
    process.exit(1)
  })
}
