#!/usr/bin/env node
// Minimal Stripe Checkout stand-in with a fault switch, for payment-provider game days.
//   node infra/drills/fake-stripe.mjs --port 4400
//   curl -X POST 'localhost:4400/__fault?mode=503'   # ok | 503 | hang | reset
// The API points at it with STRIPE_API_BASE=http://127.0.0.1:4400 (EXTERNAL_APIS_MODE=live, sk_test_ key).
import { createServer } from 'node:http';
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({ options: { port: { type: 'string', default: '4400' } } });
let mode = 'ok';
const stats = { ok: 0, '503': 0, hang: 0, reset: 0 };
const hung = new Set();

createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/__fault') {
    mode = url.searchParams.get('mode') ?? mode;
    if (mode !== 'hang') for (const r of hung) r.destroy(); // end the black hole
    hung.clear();
    res.end(JSON.stringify({ mode, stats }));
    return;
  }
  if (url.pathname === '/__stats') return res.end(JSON.stringify({ mode, stats }));
  if (req.method !== 'POST' || url.pathname !== '/v1/checkout/sessions') {
    res.statusCode = 404;
    return res.end();
  }
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    stats[mode]++;
    if (mode === 'hang') return void hung.add(res.socket); // accept, never answer
    if (mode === 'reset') return void req.socket.destroy();
    if (mode === '503') {
      res.writeHead(503, { 'content-type': 'application/json' });
      return res.end('{"error":{"message":"fake outage"}}');
    }
    const order = new URLSearchParams(body).get('client_reference_id') ?? 'x';
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id: `cs_test_${order}`, url: `http://127.0.0.1:${a.port}/pay/${order}` }));
  });
}).listen(Number(a.port), '127.0.0.1', () => console.log(`fake-stripe on :${a.port}`));
