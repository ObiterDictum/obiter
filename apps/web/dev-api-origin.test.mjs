import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveDevApiOrigin } from './dev-api-origin.mjs'

test('refuses an unconfigured non-shared dev server instead of the shared API', () => {
  assert.throws(
    () =>
      resolveDevApiOrigin({
        processEnv: {},
        fileEnv: {},
        webPort: 3004,
      }),
    /must not fall back to the shared dev API/,
  )
})

test('does not echo credentials from a malformed origin', () => {
  let message = ''
  try {
    resolveDevApiOrigin({
      processEnv: {},
      fileEnv: { OBITER_API_ORIGIN: 'http://user:s3cr3t@' },
      webPort: 3002,
    })
  } catch (error) {
    message = error.message
  }

  assert.match(message, /OBITER_API_ORIGIN/)
  assert.ok(!message.includes('s3cr3t'), 'the credential must not be echoed')
  assert.match(message, /<redacted>/)
})
