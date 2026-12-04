// Minimaler AMP-API-Client: Login + Instanzliste. Meldet sich bei abgelaufener Sitzung neu an.

export function createAmpClient({ baseUrl, username, password, fetchImpl = fetch, timeoutMs = 8000 }) {
  const base = baseUrl.replace(/\/$/, '');
  let sessionId = null;

  async function call(path, body) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`${base}/API/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (res.status === 401) return { unauthorized: true };
      if (!res.ok) throw new Error(`AMP ${path}: HTTP ${res.status}`);
      const data = await res.json();
      if (data && typeof data === 'object' && !Array.isArray(data) && /unauthori[sz]ed/i.test(`${data.Title} ${data.Message}`)) {
        return { unauthorized: true };
      }
      return { data };
    } finally {
      clearTimeout(timer);
    }
  }

  async function login() {
    const { data } = await call('Core/Login', { username, password, token: '', rememberMe: false });
    if (!data?.success || !data.sessionID) throw new Error('AMP-Login fehlgeschlagen (Benutzer/Passwort/Rechte prüfen)');
    sessionId = data.sessionID;
  }

  async function getInstances() {
    if (!sessionId) await login();
    let r = await call('ADSModule/GetInstances', { SESSIONID: sessionId });
    if (r.unauthorized) {
      await login();
      r = await call('ADSModule/GetInstances', { SESSIONID: sessionId });
      if (r.unauthorized) throw new Error('AMP: keine Berechtigung für ADSModule/GetInstances');
    }
    // Neuere AMP-Versionen liefern { result: [...] }, ältere direkt das Array
    return Array.isArray(r.data) ? r.data : (r.data?.result ?? []);
  }

  return { getInstances };
}
