# Self-hosting on a VPS

Run SalesIQ on a single VPS (DigitalOcean, Hetzner, Linode, AWS Lightsail, …) without Docker. Good for production self-hosting at small/medium scale.

## Sizing

For a single workspace with 10k contacts and modest cadence volume:

- **CPU**: 1 vCPU is enough; 2 is comfortable
- **RAM**: 2 GB minimum, 4 GB recommended
- **Disk**: 20 GB
- **Postgres**: same machine is fine for evaluation; offload to managed Postgres for production

## Prerequisites

- Ubuntu 24.04 LTS (or similar)
- Node 20+ (install via NodeSource or fnm)
- Postgres 16+
- Caddy or Nginx for TLS termination
- A domain pointed at the VPS

## Step 1: Install Postgres

```bash
sudo apt update && sudo apt install -y postgresql postgresql-contrib
sudo -u postgres psql <<SQL
CREATE USER salesiq WITH PASSWORD 'REPLACE_ME';
CREATE DATABASE salesiq OWNER salesiq;
SQL
```

## Step 2: Install Node 20

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # should be 20.x
```

## Step 3: Clone and install

```bash
sudo useradd -m -s /bin/bash salesiq
sudo -u salesiq -i

# As the salesiq user:
git clone https://github.com/SalesIQ/salesIQ-intelligence-community.git /opt/salesiq
cd /opt/salesiq
npm ci
cp .env.example .env.local
$EDITOR .env.local  # fill in all values
```

Key env vars:

```env
DATABASE_URL="postgresql://salesiq:REPLACE_ME@localhost:5432/salesiq"
DIRECT_URL="postgresql://salesiq:REPLACE_ME@localhost:5432/salesiq"
NEXT_PUBLIC_APP_URL="https://salesiq.example.com"
ENCRYPTION_SECRET="$(openssl rand -hex 32)"
# ... etc
```

## Step 4: Apply schema

```bash
npx prisma db push
npm run build
```

## Step 5: Run as a systemd service

`/etc/systemd/system/salesiq.service`:

```ini
[Unit]
Description=SalesIQ
After=network.target postgresql.service

[Service]
Type=simple
User=salesiq
WorkingDirectory=/opt/salesiq
EnvironmentFile=/opt/salesiq/.env.local
ExecStart=/usr/bin/npm start
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable salesiq
sudo systemctl start salesiq
sudo journalctl -u salesiq -f   # follow logs
```

## Step 6: TLS via Caddy

```bash
sudo apt install -y caddy
```

`/etc/caddy/Caddyfile`:

```caddyfile
salesiq.example.com {
  reverse_proxy localhost:3000
}
```

```bash
sudo systemctl reload caddy
```

Caddy auto-provisions Let's Encrypt certificates.

## Step 7: Inngest

Two options, same as Vercel deployment:

- **Inngest Cloud**: set `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` in `.env.local`. Restart the service.
- **Self-hosted Inngest**: run a second systemd service for the Inngest dev binary. See <https://www.inngest.com/docs/self-hosting>.

## Cron jobs

`vercel.json` is only respected on Vercel. Self-hosted needs an OS-level cron:

```bash
sudo crontab -u salesiq -e
```

Add:

```cron
*/15 * * * * curl -s -H "Authorization: Bearer $CRON_SECRET" https://salesiq.example.com/api/cadences/cron-send
*/30 * * * * curl -s -H "Authorization: Bearer $SIGNAL_CRON_SECRET" https://salesiq.example.com/api/signals/cron-run
0 3 * * * curl -s -H "Authorization: Bearer $CRON_SECRET" https://salesiq.example.com/api/tenders/cron-run
```

(Substitute the actual secret values, not the variable names — crontab doesn't expand env vars.)

## Updating

```bash
sudo -u salesiq -i
cd /opt/salesiq
git pull
npm ci
npx prisma db push
npm run build
exit
sudo systemctl restart salesiq
```

## Backups

```bash
sudo -u postgres pg_dump salesiq | gzip > /backups/salesiq-$(date +%F).sql.gz
```

Cron daily, retain 30 days.

## Monitoring

For basic alerting:

- `journalctl -u salesiq` for app logs
- `pg_stat_activity` to inspect DB load
- Add a simple health-check cron: `curl https://salesiq.example.com/api/health` (TODO: ship a `/api/health` endpoint — issue #TBD)

## Related docs

- [Getting started](../getting-started.md)
- [Docker deployment](docker.md)
- [Vercel deployment](vercel.md)
