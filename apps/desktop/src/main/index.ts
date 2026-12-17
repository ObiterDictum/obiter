import { redactMessage, errorFrames } from '@obiter/config/error-reporting'
import {
  app,
  ipcMain,
  nativeTheme,
  BrowserWindow,
  net,
  protocol,
  safeStorage,
  session,
  shell,
} from 'electron'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pathToFileURL } from 'node:url'
import { resolveRendererPath } from './renderer-path'
import { DesktopAuthTokenStore } from './auth-token-store'
import { DesktopContentKeyStore } from './content-key-store'
import { isAllowedNavigation, parseAllowedOrigin } from './navigation-guard'
import {
  attachWebContentsSecurityGuards,
  buildDesktopContentSecurityPolicy,
  isAllowedPermission,
  withCspResponseHeader,
} from './security-policy'
import { createPlatformUpdater, startDesktopUpdates } from './updates'
import {
  DesktopWordRoundtripManager,
  type WordRoundtripOpenInput,
} from './word-roundtrip'

const __dirname = dirname(fileURLToPath(import.meta.url))

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'obiter',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
])

function resolvePackagedApiOrigin(): string {
  const raw = (process.env.OBITER_API_ORIGIN ?? '').trim()

  if (raw.length > 0) {
    try {
      const parsed = new URL(raw)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return raw
      }
      console.error(
        `[obiter] OBITER_API_ORIGIN "${raw}" is not an http/https URL; falling back to the build default.`,
      )
    } catch {
      console.error(
        `[obiter] OBITER_API_ORIGIN "${raw}" is not a valid URL; falling back to the build default.`,
      )
    }
  }

  return __PACKAGED_API_ORIGIN_DEFAULT__
}

const packagedApiOrigin = app.isPackaged ? resolvePackagedApiOrigin() : null
const desktopCsp = buildDesktopContentSecurityPolicy(packagedApiOrigin)
const allowedOrigin = parseAllowedOrigin(
  process.env.ELECTRON_RENDERER_URL ?? 'obiter://desktop-auth',
)

ipcMain.on('obiter:get-api-origin', (event) => {
  event.returnValue = packagedApiOrigin
})

const authTokenStore = new DesktopAuthTokenStore(
  join(app.getPath('userData'), 'desktop-auth-token'),
  safeStorage,
)

ipcMain.handle('obiter:get-auth-token', () => authTokenStore.get())
ipcMain.handle('obiter:set-auth-token', (_event, token: unknown) => {
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new Error('Desktop auth token must be a non-empty string.')
  }
  return authTokenStore.set(token)
})
ipcMain.handle('obiter:clear-auth-token', () => authTokenStore.clear())

const contentKeyStore = new DesktopContentKeyStore(
  join(app.getPath('userData'), 'personal-store-key'),
  safeStorage,
)

ipcMain.handle('obiter:get-personal-store-key', () => contentKeyStore.get())

const wordRoundtrip = new DesktopWordRoundtripManager({
  rootDir: join(app.getPath('userData'), 'word-roundtrip'),
  openPath: (filePath) => shell.openPath(filePath),
  onSaved: (event) => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.isDestroyed()) {
        window.webContents.send('obiter:word-saved', event)
      }
    }
  },
})

function parseWordRoundtripOpenInput(raw: unknown): WordRoundtripOpenInput {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid Word round-trip payload.')
  }
  const fields = Object.fromEntries(Object.entries(raw))
  const documentId = fields.documentId
  const versionId = fields.versionId
  const filename = fields.filename
  const baseSha256 = fields.baseSha256
  const bytesBase64 = fields.bytesBase64
  if (
    typeof documentId !== 'string' ||
    typeof versionId !== 'string' ||
    typeof filename !== 'string' ||
    typeof baseSha256 !== 'string' ||
    typeof bytesBase64 !== 'string'
  ) {
    throw new Error('Incomplete Word round-trip payload.')
  }
  return { documentId, versionId, filename, baseSha256, bytesBase64 }
}

ipcMain.handle('obiter:word-open', (_event, raw: unknown) =>
  wordRoundtrip.openDocument(parseWordRoundtripOpenInput(raw)),
)

ipcMain.handle('obiter:word-close', (_event, sessionId: unknown) => {
  if (typeof sessionId !== 'string' || sessionId.trim().length === 0) return
  wordRoundtrip.closeSession(sessionId)
})

const windowBackground = nativeTheme.shouldUseDarkColors ? '#1a1612' : '#f4efe4'

function registerRendererProtocol() {
  const rendererRoot = join(__dirname, '../renderer')

  protocol.handle('obiter', async (request) => {
    let requestPath: string
    try {
      requestPath = decodeURIComponent(new URL(request.url).pathname)
    } catch {
      return new Response('Bad Request', { status: 400 })
    }

    const resolved = resolveRendererPath(rendererRoot, requestPath)
    if (resolved === null) {
      return new Response('Forbidden', { status: 403 })
    }

    try {
      const upstream = await net.fetch(pathToFileURL(resolved).toString())
      const headers = new Headers(upstream.headers)
      headers.set('Content-Security-Policy', desktopCsp)
      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers,
      })
    } catch {
      return new Response('Not Found', { status: 404 })
    }
  })
}

function registerSessionSecurityHandlers() {
  session.defaultSession.setPermissionRequestHandler(
    (webContents, permission, callback, details) => {
      const requestingUrl = details.requestingUrl || webContents.getURL()
      callback(isAllowedPermission(permission, allowedOrigin, requestingUrl))
    },
  )

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    if (!isAllowedNavigation(allowedOrigin, details.url)) {
      callback({ responseHeaders: details.responseHeaders })
      return
    }
    callback({
      responseHeaders: withCspResponseHeader(
        details.responseHeaders,
        desktopCsp,
      ),
    })
  })
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1480,
    height: 960,
    minWidth: 1180,
    minHeight: 780,
    backgroundColor: windowBackground,
    autoHideMenuBar: true,
    title: 'Obiter',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      sandbox: true,
    },
  })

  attachWebContentsSecurityGuards(
    mainWindow.webContents,
    allowedOrigin,
    (url) => shell.openExternal(url),
  )

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadURL('obiter://desktop-auth/index.html')
  }
}

let updates: ReturnType<typeof startDesktopUpdates> | null = null

ipcMain.handle('obiter:update-status', () => updates?.readyVersion() ?? null)
ipcMain.handle('obiter:restart-to-update', () => updates?.restart() ?? false)

app.whenReady().then(() => {
  registerRendererProtocol()
  registerSessionSecurityHandlers()
  createWindow()

  if (app.isPackaged) {
    void import('electron-updater')
      .then(({ default: electronUpdater }) => {
        const updater = createPlatformUpdater(
          process.platform,
          process.env,
          electronUpdater,
        )
        if (!updater) return
        updates = startDesktopUpdates({
          updater,
          timers: { setInterval, clearInterval },
          onReady: (version) => {
            for (const window of BrowserWindow.getAllWindows())
              window.webContents.send('obiter:update-ready', version)
          },
        })
      })
      .catch((error: unknown) => {
        console.error('[obiter] could not start the updater:', error)
      })
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('before-quit', () => {
  wordRoundtrip.closeAll()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

process.on('uncaughtExceptionMonitor', (error) => {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed())
      window.webContents.send('obiter:main-error', {
        kind: redactMessage(error.name),
        message: redactMessage(error.message),
        stack: [
          'Error',
          ...errorFrames(error).map(
            (frame) =>
              `    at ${frame.function || 'main'} (${frame.file}:${frame.line}:${frame.column})`,
          ),
        ].join('\n'),
      })
  }
})
