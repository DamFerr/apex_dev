# Deploying the Apex backend on a server (S.3)

Runs the API and the data collector 24/7 on a small EU VPS, behind Caddy (automatic HTTPS). One process, one SQLite file on the server's disk. For private use (you and testers) behind an access token; not a public release (see `PLAN.md` S.5).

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
openssl rand -hex 32        # prints the access token: copy it
nano .env                   # fill in APEX_DOMAIN, APEX_ACCESS_TOKEN (paste), RIOT_API_KEY; save with Ctrl+O, exit Ctrl+X
```
`.env` stays on the server (git-ignored). Never paste the key or token anywhere public.

## 5. Start
```bash
docker compose up -d --build
docker compose ps           # api should say "healthy", caddy "running"
docker compose logs -f api  # Ctrl+C to leave; look for "Apex API running ... (access token required)"
```
First start takes a few minutes (build, certificate).

## 6. Check it
From your own PC (PowerShell):
```powershell
curl.exe https://apex.yourdomain.com/health
curl.exe -i https://apex.yourdomain.com/v1/collector
curl.exe -H "Authorization: Bearer <your token>" https://apex.yourdomain.com/v1/collector
```
Expect: `{"ok":true,"hasKey":true}`, then `401`, then the collector status JSON (it starts empty: this is a fresh database until S.4).

## 7. Use it in the app
Settings > Data: set **Backend address** to `https://apex.yourdomain.com`, paste the **Access token**, press **Test connection** ("Backend is running and has an API key").
The app on your PC still works with the local backend if you set the address back to `http://127.0.0.1:8787` and clear the token.

## Everyday commands (on the server, in `apex_dev`)
| Task | Command |
|---|---|
| Logs | `docker compose logs -f api` |
| Restart | `docker compose restart api` |
| Update to the latest code | `git pull && docker compose up -d --build` |
| Change a setting (key, token, collector) | `nano .env && docker compose up -d` |
| Stop | `docker compose down` (the database volume is kept) |

The database lives in the Docker volume `apex-data` (inside the API container: `/data/apex.db`). `docker compose down -v` DELETES it: never use `-v`. Moving your current local `apex.db` here and the daily backup are step S.4.

## Troubleshooting
- `APEX_ACCESS_TOKEN` / `APEX_DOMAIN` error on `up`: the value is empty in `.env`.
- No certificate / browser warning: the name does not point at the server yet, or ports 80/443 are closed. Check `docker compose logs caddy`.
- `RIOT_API_KEY is missing` in the api log: fill it in `.env`, then `docker compose up -d`.
- Personal Riot keys have low limits; the collector uses `COLLECT_SHARE` (default 0.8) of them. Lower it in `.env` if the app feels slow.
