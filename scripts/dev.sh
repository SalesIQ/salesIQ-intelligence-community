#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f .env.local ]; then
  echo "❌ .env.local not found. Copy .env.local.example to .env.local and fill in your values."
  exit 1
fi

# Auto-detect secret source: if .env.local contains 1Password refs, resolve them
# via `op run`; otherwise launch dev directly with the values as written.
if grep -q '^[^#]*op://' .env.local; then
  if ! command -v op >/dev/null 2>&1; then
    echo "❌ .env.local uses 1Password references (op://) but the 'op' CLI is not installed."
    echo "   Either install it (https://developer.1password.com/docs/cli/get-started/)"
    echo "   or replace op:// references with plain values in .env.local."
    exit 1
  fi
  exec op run --env-file=.env.local -- npm run dev
fi

exec npm run dev
