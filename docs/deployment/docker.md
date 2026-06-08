# Self-hosting with Docker

Run the entire SalesIQ stack on a single machine with `docker compose`. Best for evaluation, development, or small self-hosted setups.

> **Note**: the bundled `docker-compose.yml` only ships the **database** and **Inngest dev server**. The Next.js app itself runs outside of Docker via `npm run dev` (development) or as a separate `next start` process (production). A future task is to add a Dockerfile for the app itself.

## Quick start (development)

```bash
git clone https://github.com/SalesIQ/salesIQ-intelligence-community.git
cd salesIQ-intelligence-community
cp .env.example .env.local
# Edit .env.local with your keys (see docs/getting-started.md)

make setup       # docker compose up -d + npm install + prisma db push
make dev         # next dev on localhost:3000
```

## What `docker compose up -d` brings up

- **postgres:16** on `localhost:5432` (user/pass: `postgres`/`postgres`, db: `salesiq`)
- **inngest dev server** on `localhost:8288` with a UI for inspecting job runs

To inspect:

```bash
docker compose ps
docker compose logs -f postgres
docker compose logs -f inngest
```

To stop:

```bash
docker compose down       # stops services, keeps data
docker compose down -v    # stops + wipes the database
```

## Production-style deployment

For a real self-hosted production setup, you need:

1. **Postgres in Docker** (or a managed Postgres — Supabase, RDS, Neon).
2. **Inngest** either via Inngest Cloud or self-hosted (see <https://www.inngest.com/docs/self-hosting>).
3. **The Next.js app** as a long-running Node process.

Build the production app:

```bash
npm run build
NODE_ENV=production npm start
```

Behind a reverse proxy (Nginx, Caddy) terminating TLS on port 443.

### Sample systemd unit

```ini
[Unit]
Description=SalesIQ
After=network.target docker.service

[Service]
Type=simple
WorkingDirectory=/opt/salesiq
EnvironmentFile=/opt/salesiq/.env.local
ExecStart=/usr/bin/npm start
Restart=on-failure
User=salesiq

[Install]
WantedBy=multi-user.target
```

### Sample Caddyfile

```caddyfile
salesiq.example.com {
  reverse_proxy localhost:3000
}
```

## Adding a Dockerfile for the app (TODO)

A roadmap item is to ship a multi-stage Dockerfile so the entire stack can run via `docker compose up`. PRs welcome — see issue #TBD.

The shape would be:

```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npm run build

FROM node:20-alpine
WORKDIR /app
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/public ./public
COPY --from=builder /app/package.json ./
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/src ./src
EXPOSE 3000
CMD ["npm", "start"]
```

## Backups

The bundled docker-compose stores Postgres data in a named volume `pgdata`. To back it up:

```bash
docker compose exec postgres pg_dump -U postgres -d salesiq > backup-$(date +%F).sql
```

To restore:

```bash
docker compose exec -T postgres psql -U postgres -d salesiq < backup-2026-05-12.sql
```

## Related docs

- [Getting started](../getting-started.md)
- [Deployment to Vercel](vercel.md)
- [Self-hosting on a VPS](self-hosted.md)
