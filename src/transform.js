// Wandelt die AMP-Antwort (ADSModule/GetInstances) in die öffentliche, gefilterte Form um.
// Hier wird entschieden, was nach außen geht: NUR die Felder unten, nichts sonst.

const metric = (inst, ...names) => {
  const m = inst?.Metrics || {};
  for (const n of names) if (m[n]) return m[n];
  return null;
};

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

function portOf(inst) {
  const eps = Array.isArray(inst?.ApplicationEndpoints) ? inst.ApplicationEndpoints : [];
  const ep = eps.find(e => /minecraft|server address|game/i.test(e?.DisplayName || '')) || eps[0];
  const m = String(ep?.Endpoint || '').match(/:(\d{2,5})$/);
  return m ? Number(m[1]) : null;
}

/**
 * @param {Array} targets  Antwort von ADSModule/GetInstances
 * @param {{ publicHost: string, hostOverrides?: Record<string,string>, hide?: string[] }} opts
 * @returns {Array<{name,address,running,players,maxPlayers,cpu,ramMB,ramMaxMB,tps}>}
 */
export function toPublicServers(targets, { publicHost, hostOverrides = {}, hide = [] }) {
  const hidden = hide.map(h => h.toLowerCase());
  const list = [];
  for (const target of Array.isArray(targets) ? targets : []) {
    for (const inst of target?.AvailableInstances || []) {
      if (!/minecraft/i.test(`${inst.Module} ${inst.ModuleDisplayName}`)) continue;
      if (!inst.Running) continue;
      const name = String(inst.FriendlyName || inst.InstanceName || '').trim().slice(0, 64);
      if (!name || hidden.includes(name.toLowerCase()) || hidden.includes(String(inst.InstanceName).toLowerCase())) continue;

      const users = metric(inst, 'Active Users');
      const cpu = metric(inst, 'CPU Usage');
      const ram = metric(inst, 'Memory Usage');
      const tps = metric(inst, 'TPS', 'Ticks Per Second');
      const port = portOf(inst);
      const host = hostOverrides[name] || hostOverrides[inst.InstanceName] || publicHost;

      list.push({
        name,
        address: port ? `${host}:${port}` : host,
        running: true,
        players: num(users?.RawValue),
        maxPlayers: num(users?.MaxValue),
        cpu: num(cpu?.Percent),
        ramMB: num(ram?.RawValue),
        ramMaxMB: num(ram?.MaxValue),
        tps: num(tps?.RawValue),
      });
    }
  }
  return list.sort((a, b) => a.name.localeCompare(b.name));
}
