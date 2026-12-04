// AMP-Proxy für tore26server.cc
// Gibt laufende Minecraft-Server mit Stats als JSON aus: GET /servers
// Zugangsdaten nur über Umgebungsvariablen (.env), niemals im Code.

import http from 'node:http';
import { createAmpClient } from './src/amp.js';
import { toPublicServers } from './src/transform.js';

const env = (k, d) => process.env[k] ?? d;
const need = (k) => { const v = process.env[k]; if (!v) { console.error(`Fehlt: ${k}`); process.exit(1); } return v; };

const PORT = Number(env('PORT', 8787));
const CACHE_SECONDS = Math.max(10, Number(env('CACHE_SECONDS', 20)));
const ALLOWED_ORIGINS = env('ALLOWED_ORIGINS', 'https://tore26server.cc').split(',').map(s => s.trim()).filter(Boolean);
const opts = {
  publicHost: need('PUBLIC_HOST'),
  hostOverrides: JSON.parse(env('HOST_OVERRIDES', '{}')),
  hide: env('HIDE', '').split(',').map(s => s.trim()).filter(Boolean),
};

const amp = createAmpClient({ baseUrl: need('AMP_URL'), username: need('AMP_USER'), password: need('AMP_PASSWORD') });

let cache = { at: 0, body: null };
let inflight = null;

async function getServers() {
  if (cache.body && Date.now() - cache.at < CACHE_SECONDS * 1000) return cache.body;
  // Viele gleichzeitige Besucher lösen nur EINE Abfrage aus
  inflight ??= (async () => {
    try {
      const servers = toPublicServers(await amp.getInstances(), opts);
      cache = { at: Date.now(), body: JSON.stringify({ updatedAt: new Date().toISOString(), servers }) };
    } catch (e) {
      console.error(new Date().toISOString(), e.message); // Details nur ins Log, nie an Besucher
      if (!cache.body) throw e;
      // Bei Fehlern den letzten guten Stand weitergeben
    } finally {
      inflight = null;
    }
    return cache.body;
  })();
  return inflight;
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET' }); return res.end(); }
  if (req.method !== 'GET') { res.writeHead(405); return res.end(); }

  const path = new URL(req.url, 'http://x').pathname;
  if (path === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  if (path !== '/servers') { res.writeHead(404); return res.end(); }

  try {
    const body = await getServers();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${CACHE_SECONDS}` });
    res.end(body);
  } catch {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end('{"error":"upstream unavailable"}');
  }
});

server.listen(PORT, () => console.log(`amp-proxy läuft auf :${PORT}, Cache ${CACHE_SECONDS}s`));
