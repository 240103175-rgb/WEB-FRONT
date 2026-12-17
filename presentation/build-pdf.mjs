#!/usr/bin/env node
// Renders presentation/deck.html -> presentation/final_presentation.pdf using headless Chrome.
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));
const HTML = resolve(DIR, 'deck.html');
const PDF = resolve(DIR, 'final_presentation.pdf');

const CHROME_CANDIDATES = [
  process.env.CHROME_BIN,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

const chrome = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!chrome) {
  console.error('Chrome/Chromium not found. Set CHROME_BIN to your Chrome binary.');
  process.exit(1);
}

execFileSync(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--allow-file-access-from-files',
    '--no-pdf-header-footer',
    `--print-to-pdf=${PDF}`,
    pathToFileURL(HTML).href,
  ],
  { stdio: 'pipe' },
);

const bytes = statSync(PDF).size;
console.warn(`Built ${PDF} (${(bytes / 1024).toFixed(1)} KB)`);
