# amp-proxy

Liest die **laufenden Minecraft-Server** aus deinem AMP-Panel und gibt sie gefiltert als JSON aus.
Die Website zeigt damit automatisch alle Server an, die gerade online sind. Die AMP-Zugangsdaten
bleiben auf dem Server und kommen nie in den Browser.

```
GET /servers  →  { "updatedAt": "...", "servers": [
  { "name": "ProjectInfinity", "address": "amp.tore26server.cc:25567", "running": true,
    "players": 3, "maxPlayers": 20, "cpu": 23, "ramMB": 4100, "ramMaxMB": 8192, "tps": 19.8 } ] }
GET /health   →  ok
```

Felder, die AMP nicht liefert, sind `null`. Instanz-IDs, interne IPs, Pfade und Konsolenausgaben
werden **nie** weitergegeben. AMP wird höchstens alle `CACHE_SECONDS` abgefragt, egal wie viele
Besucher kommen. Fällt AMP aus, liefert der Proxy den letzten guten Stand.

## 1. Nur-Lese-Benutzer im AMP-Panel anlegen

Mach das in der **Hauptinstanz (ADS)**. Die Menünamen können je nach AMP-Version leicht abweichen.

1. **Configuration → Role Management → Create Role**, Name z. B. `Website (nur lesen)`.
   Lass alles **aus** und schalte nur das ein, was zum Auslesen der Instanzliste nötig ist:
   - unter **ADS**: das Recht, Instanzen anzuzeigen bzw. aufzulisten (meist *ADS → Instances → View/List*, nicht *Manage*, *Create*, *Start/Stop* oder *Delete*)
   - unter **Instances**: nur die Minecraft-Instanzen, die auf der Website erscheinen dürfen, mit dem Recht, ihren Status zu sehen
   - **Nicht** vergeben: Console, File Manager, Settings, Start/Stop/Restart, Updates, Backups, User Management, Scheduler
2. **Configuration → User Management → Create User**, Name z. B. `website-proxy`.
   Vergib ein **langes, zufälliges Passwort**, das du nirgends sonst benutzt (Passwortmanager). Gib ihm
   **nur** die Rolle von oben und **nicht** die Rolle *Super Admins*. 2FA lässt du für diesen Benutzer aus, weil sich
   der Proxy automatisch anmelden muss. Das Konto ist ja auf Lesen beschränkt.
3. **Testen:** Melde dich einmal im Browser als `website-proxy` an. Du solltest die Instanzen sehen, aber
   nichts starten, stoppen oder öffnen können. Fehlt dem Proxy später ein Recht, steht im Log
   `AMP: keine Berechtigung für ADSModule/GetInstances`. Dann musst du in der Rolle das Anzeigerecht
   für Instanzen ergänzen.

## 2. Auf dem Hetzner-Server starten

Bei jedem Push auf `main` testet GitHub Actions den Code und baut ein Docker-Image nach
`ghcr.io/papxx/amp-proxy` (Tags: `latest`, Commit-Hash und bei Git-Tags `v1.2.3` die Version).

```bash
git clone https://github.com/Papxx/amp-proxy.git
cd amp-proxy
cp .env.example .env
nano .env                   # Passwort und Adressen eintragen
chmod 600 .env
docker compose pull && docker compose up -d
curl -s localhost:8787/servers   # Test
```

Ist das Repo privat, gilt das auch für das Image. Melde dich dann einmalig auf dem Server an:
`docker login ghcr.io -u Papxx` mit einem GitHub-Token (Recht `read:packages`).

### Änderungen ausrollen

1. Code ändern, `npm test`, committen, `git push`
2. Unter *Actions* auf GitHub warten, bis der Lauf grün ist
3. Auf dem Server: `docker compose pull && docker compose up -d`

Willst du ohne GitHub direkt auf dem Server bauen, geht das mit `git pull && docker compose up -d --build`.
Eine feste Version statt `latest` bekommst du mit `git tag v1.0.0 && git push --tags`. Dann trägst du in
der `docker-compose.yml` `image: ghcr.io/papxx/amp-proxy:1.0.0` ein.

Ohne Docker: Node ≥ 22.9, `npm start` (liest `.env` automatisch).

## 3. Von außen erreichbar machen (HTTPS)

Caddy, z. B. als eigene Subdomain:

```
mc-api.tore26server.cc {
    reverse_proxy 127.0.0.1:8787
}
```

nginx: `location / { proxy_pass http://127.0.0.1:8787; }` in einem HTTPS-Serverblock.
`AMP_URL` bitte als öffentliche HTTPS-Adresse angeben (`https://amp.tore26server.cc`).
`127.0.0.1` funktioniert im Docker-Container nicht, weil das der Container selbst ist.

## Entwickeln

```bash
npm test     # Unit-Tests (keine Abhängigkeiten nötig)
```

`src/transform.js` entscheidet, was nach außen geht. Neue Felder bitte nur dort ergänzen.
