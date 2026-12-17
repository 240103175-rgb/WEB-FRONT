import { defineConfig, devices } from '@playwright/test';

// E2E against real API (PGlite, mock external APIs) + Next.js. CI uploads traces/screenshots as PR evidence.
const API_PORT = 4100;
const WEB_PORT = 3100;

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['github']] : 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'on',
    ...devices['Pixel 7'], // ICP buyers come from Instagram on phones
  },
  webServer: [
    {
      // Hermetic: fresh DB every run (seed + server share apps/api/.data/e2e).
      command:
        "node -e \"require('fs').rmSync('apps/api/.data/e2e',{recursive:true,force:true})\" && pnpm --filter @silteme/api db:seed && pnpm --filter @silteme/api exec tsx src/server.ts",
      port: API_PORT,
      reuseExistingServer: !process.env.CI,
      env: {
        PORT: String(API_PORT),
        DATABASE_URL: 'pglite://.data/e2e',
        SEED_PAGES: '1',
        EXTERNAL_APIS_MODE: 'mock',
        APP_URL: `http://localhost:${WEB_PORT}`,
        API_URL: `http://localhost:${API_PORT}`,
        UPLOAD_DIR: '.data/e2e-uploads',
        WEB_REVALIDATE_URL: `http://localhost:${WEB_PORT}/api/revalidate`,
      },
      cwd: '../..',
      timeout: 120_000,
    },
    {
      // Fresh ISR cache every run, otherwise pages from a previous seed (old product ids) are served.
      command: `node -e "require('fs').rmSync('.next-e2e',{recursive:true,force:true})" && pnpm exec next dev -p ${WEB_PORT}`,
      port: WEB_PORT,
      reuseExistingServer: !process.env.CI,
      env: {
        NEXT_PUBLIC_API_URL: `http://localhost:${API_PORT}`,
        WEB_REVALIDATE_SECRET: 'dev-revalidate-secret',
        NEXT_DIST_DIR: '.next-e2e',
      },
      timeout: 180_000,
    },
  ],
});
