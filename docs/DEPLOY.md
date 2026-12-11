# Deploying the Apex backend on a server (S.3)

Runs the API and the data collector 24/7 on a small EU VPS, behind Caddy (automatic HTTPS). One process, one SQLite file on the server's disk. The backend is open (no login in the app, S.6): abuse is limited per client IP, and only you (admin token) can start or stop the collector. Use a production Riot key before a real public release (see `PLAN.md` S.5); with a personal key, keep `CLIENT_RATE_PER_MIN` low.

You need: a VPS with Ubuntu 24.04 (1 vCPU, 2 GB RAM, 20 GB disk is enough to start), a domain name (or the free `sslip.io` trick below), your Riot API key.

## 1. Create the server
1. Create a VPS at any provider (for example Hetzner, in a EU location). Choose Ubuntu 24.04 and add your SSH key.
2. In the provider's firewall allow inbound **22** (SSH), **80** and **443** (HTTPS). Nothing else.
3. Note the server's public IPv4 address.

## 2. Point a name at it
- **With a domain:** add an `A` record, e.g. `apex.yourdomain.com` -> the server IP. Wait a few minutes.
- **Without a domain:** use `<ip with dashes>.sslip.io`, e.g. for 203.0.113.7 use `203-0-113-7.sslip.io`. It resolves to that IP by itself and Caddy can get a certificate for it.

## 3. Install Docker (once)
```bash
ssh root@<server-ip>
curl -fsSL https://get.docker.com | sh
```

## 4. Get the code and configure
```bash
git clone https://github.com/DamFerr/apex_dev.git
cd apex_dev
cp .env.server.example .env
openssl rand -hex 32        # prints the admin token: copy it
nano .env                   # fill in APEX_DOMAIN, APEX_ADMIN_TOKEN (paste), RIOT_API_KEY; keep the APEX_OPEN, CLIENT_RATE_PER_MIN and TRUST_PROXY lines; save with Ctrl+O, exit Ctrl+X
```
The API refuses to start if `APEX_OPEN=1`, `CLIENT_RATE_PER_MIN` (above 0) or `APEX_ADMIN_TOKEN` is missing. The admin token is the only way to start/stop the collector (Settings > Data > Advanced > Admin token); without it that gets 403.

`.env` stays on the server (git-ignored). Never paste the key or token anywhere public.

## 5. Start
```bash
docker compose up -d --build
docker compose ps           # api should say "healthy", caddy "running"
docker compose logs -f api  # Ctrl+C to leave; look for "Apex API running ... (admin token for collector start/stop)"
```
First start takes a few minutes (build, certificate).

## 6. Check it
From your own PC (PowerShell):
```powershell
curl.exe https://apex.yourdomain.com/health
curl.exe https://apex.yourdomain.com/v1/collector
curl.exe -i -X POST -H "X-Apex: 1" https://apex.yourdomain.com/v1/collector/stop
```
Expect: `{"ok":true,"hasKey":true}`, then the collector status JSON (it starts empty on a fresh database), then `403` (stop needs the admin token).

## 7. Use it in the app
Settings > Data > Advanced: set **Backend address** to `https://apex.yourdomain.com`, press **Test connection** ("Backend is running and has an API key"). As the owner, also paste the **Admin token** so you can pause/resume the collector.
The app on your PC still works with the local backend if you set the address back to `http://127.0.0.1:8787`.

## Backups (daily, S.4)
`scripts/backup-db.sh` makes a safe snapshot of the database while the collector keeps running (it uses SQLite `VACUUM INTO`, not a raw file copy), saves it compressed in `~/apex-backups/` and keeps the newest 3. It needs about 1.5x the database size while it runs, stops with `Backup FAILED` (see `backup.log`) if that would leave under 2 GB free, removes its temporary files when it fails, and after a good backup deletes any uncompressed `apex-*.db` in that folder.
```bash
cd ~/apex_dev
chmod +x scripts/backup-db.sh        # once
./scripts/backup-db.sh               # try it now: prints "Backup ok: ..."
crontab -e                           # pick nano if asked, add this line at the end, save, exit:
```
```
15 4 * * * /root/apex_dev/scripts/backup-db.sh >> /root/apex-backups/backup.log 2>&1
```
(runs every day at 04:15 server time; if you cloned somewhere else than `/root/apex_dev`, change the path). Check later with `ls -lh ~/apex-backups` and `tail ~/apex-backups/backup.log`. Change how many are kept with `KEEP=7 ...` in front of the command.

The backups are on the same server: they protect against a bad update or a deleted volume, NOT against losing the server. To also keep one on your PC (PowerShell): `scp root@<server-ip>:apex-backups/apex-*.db.gz C:\dev\backups\` (or turn on Hetzner's own backups).

**Restore** (replaces the current database; the collector stops while you do it):
```bash
cd ~/apex_dev
docker compose stop api
gunzip -k ~/apex-backups/apex-<date>.db.gz
docker compose run --rm --no-deps api rm -f /data/apex.db-wal /data/apex.db-shm   # M.7: leftovers of the OLD database would corrupt the restored one
docker compose cp ~/apex-backups/apex-<date>.db api:/data/apex.db
docker compose start api
```

## Per-client limit (S.5a)
One Riot key serves everybody, so each client IP is limited (default in `.env.server.example`: 600 requests per minute; over it the server answers 429 with `Retry-After`). To add it to a running server, put these two lines in the server's `.env` and restart:
```
CLIENT_RATE_PER_MIN=600
TRUST_PROXY=1
docker compose up -d
```
`TRUST_PROXY=1` is correct here because only Caddy can reach the API; never set it on an API port that is open to the internet. `/health` is never limited. Check: `for i in $(seq 1 700); do curl -s -o /dev/null -w "%{http_code}\n" https://YOUR_DOMAIN/v1/collector -H "Authorization: Bearer TOKEN"; done | sort | uniq -c` shows some 429.

## Everyday commands (on the server, in `apex_dev`)
| Task | Command |
|---|---|
| Logs | `docker compose logs -f api` |
| Restart | `docker compose restart api` |
| Update to the latest code | `git pull && docker compose up -d --build` |
| Change a setting (key, token, collector) | `nano .env && docker compose up -d` |
| Stop | `docker compose down` (the database volume is kept) |

The database lives in the Docker volume `apex-data` (inside the API container: `/data/apex.db`). `docker compose down -v` DELETES it: never use `-v`. Starting with a fresh database was the owner's choice (the local `apex.db` is not moved); the daily backup is in the Backups section above.

## Troubleshooting
- `APEX_DOMAIN` error on `up`: the value is empty in `.env`.
- API container exits at start with "APEX_ACCESS_TOKEN is empty" or "Open mode ... also needs ...": set `APEX_OPEN=1`, `CLIENT_RATE_PER_MIN` and `APEX_ADMIN_TOKEN` in `.env`.
- The app says "This backend is private": the server still has `APEX_ACCESS_TOKEN` set. Clear it in `.env` and `docker compose up -d`.
- No certificate / browser warning: the name does not point at the server yet, or ports 80/443 are closed. Check `docker compose logs caddy`.
- `RIOT_API_KEY is missing` in the api log: fill it in `.env`, then `docker compose up -d`.
- Personal Riot keys have low limits; the collector uses `COLLECT_SHARE` (default 0.8) of them. Lower it in `.env` if the app feels slow.
