import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toPublicServers } from '../src/transform.js';
import { createAmpClient } from '../src/amp.js';

const inst = (o) => ({
  InstanceID: 'secret-guid', InstanceName: 'ProjectInfinity01', FriendlyName: 'ProjectInfinity',
  Module: 'Minecraft', ModuleDisplayName: 'Minecraft', Running: true, IP: '10.0.0.5',
  Metrics: {
    'CPU Usage': { RawValue: 23, MaxValue: 100, Percent: 23 },
    'Memory Usage': { RawValue: 4100, MaxValue: 8192, Percent: 50 },
    'Active Users': { RawValue: 3, MaxValue: 20, Percent: 15 },
    'TPS': { RawValue: 19.8, MaxValue: 20 },
  },
  ApplicationEndpoints: [{ DisplayName: 'Minecraft Server Address', Endpoint: '0.0.0.0:25567' }],
  ...o,
});
const opts = { publicHost: 'amp.tore26server.cc' };

test('gibt laufende Minecraft-Server mit Stats aus', () => {
  const out = toPublicServers([{ AvailableInstances: [inst()] }], opts);
  assert.deepEqual(out, [{
    name: 'ProjectInfinity', address: 'amp.tore26server.cc:25567', running: true,
    players: 3, maxPlayers: 20, cpu: 23, ramMB: 4100, ramMaxMB: 8192, tps: 19.8,
  }]);
});

test('lässt interne Felder nie durch', () => {
  const json = JSON.stringify(toPublicServers([{ AvailableInstances: [inst()] }], opts));
  for (const leak of ['secret-guid', '10.0.0.5', '0.0.0.0', 'ProjectInfinity01']) assert.ok(!json.includes(leak), leak);
});

test('filtert gestoppte, Nicht-Minecraft- und versteckte Instanzen', () => {
  const out = toPublicServers([{ AvailableInstances: [
    inst({ Running: false }),
    inst({ Module: 'ADS', ModuleDisplayName: 'Application Deployment', FriendlyName: 'ADS' }),
    inst({ FriendlyName: 'Testserver ' }),
    inst({ FriendlyName: 'SMP-Server', ApplicationEndpoints: [{ DisplayName: 'Minecraft Server Address', Endpoint: '0.0.0.0:25571' }] }),
  ] }], { ...opts, hide: ['testserver'] });
  assert.deepEqual(out.map(s => s.name), ['SMP-Server']);
});

test('Host-Override pro Server und fehlende Metriken', () => {
  const out = toPublicServers([{ AvailableInstances: [inst({ FriendlyName: 'SMP-Server', Metrics: undefined })] }],
    { ...opts, hostOverrides: { 'SMP-Server': 'smp.tore26server.cc' } });
  assert.equal(out[0].address, 'smp.tore26server.cc:25567');
  assert.equal(out[0].players, null);
  assert.equal(out[0].cpu, null);
});

test('kaputte Eingaben werfen nicht', () => {
  assert.deepEqual(toPublicServers(null, opts), []);
  assert.deepEqual(toPublicServers([{}], opts), []);
});

function fakeFetch(responses) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ path: new URL(url).pathname, body: JSON.parse(init.body) });
    const r = responses.shift();
    return { ok: (r.status ?? 200) < 400, status: r.status ?? 200, json: async () => r.json };
  };
  fn.calls = calls;
  return fn;
}

test('Client meldet sich an und holt Instanzen ({result} und Array)', async () => {
  const f = fakeFetch([
    { json: { success: true, sessionID: 'S1' } },
    { json: { result: [{ AvailableInstances: [] }] } },
    { json: [{ AvailableInstances: [] }] },
  ]);
  const c = createAmpClient({ baseUrl: 'https://amp.example/', username: 'u', password: 'p', fetchImpl: f });
  assert.deepEqual(await c.getInstances(), [{ AvailableInstances: [] }]);
  assert.deepEqual(await c.getInstances(), [{ AvailableInstances: [] }]);
  assert.equal(f.calls[0].path, '/API/Core/Login');
  assert.equal(f.calls[1].body.SESSIONID, 'S1');
  assert.equal(f.calls.length, 3); // kein zweiter Login
});

test('Client meldet sich nach abgelaufener Sitzung neu an', async () => {
  const f = fakeFetch([
    { json: { success: true, sessionID: 'S1' } },
    { status: 401, json: {} },
    { json: { success: true, sessionID: 'S2' } },
    { json: [] },
  ]);
  const c = createAmpClient({ baseUrl: 'https://amp.example', username: 'u', password: 'p', fetchImpl: f });
  assert.deepEqual(await c.getInstances(), []);
  assert.equal(f.calls[3].body.SESSIONID, 'S2');
});

test('fehlgeschlagener Login gibt klare Fehlermeldung', async () => {
  const f = fakeFetch([{ json: { success: false } }]);
  const c = createAmpClient({ baseUrl: 'https://amp.example', username: 'u', password: 'x', fetchImpl: f });
  await assert.rejects(c.getInstances(), /Login fehlgeschlagen/);
});
