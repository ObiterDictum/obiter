import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:3443',
    viewport: { width: 380, height: 820 },
  },
  webServer: {
    command: 'bun run dev -- --host 127.0.0.1 --port 3443',
    url: 'http://127.0.0.1:3443',
    reuseExistingServer: !process.env.CI,
  },
})
