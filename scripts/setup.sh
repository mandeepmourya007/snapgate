#!/bin/bash
# SnapGate — one-time setup script
# Run from the snapgate/ root: bash scripts/setup.sh

set -e

echo "🚀 SnapGate setup"
echo ""

# 1. Install deps
echo "📦 Installing dependencies..."
npm install

# 2. Copy .env if not present
if [ ! -f apps/api/.env ]; then
  cp apps/api/.env.example apps/api/.env
  echo "✅ Created apps/api/.env from .env.example"
else
  echo "⏭  apps/api/.env already exists — skipping"
fi

# 3. Start Docker infra
echo ""
echo "🐳 Starting Docker infrastructure..."
docker compose up -d

# 4. Wait for Postgres to be healthy
echo "⏳ Waiting for Postgres to be ready..."
for i in $(seq 1 20); do
  if docker compose exec -T postgres pg_isready -U snapgate -q 2>/dev/null; then
    echo "✅ Postgres is ready"
    break
  fi
  sleep 2
done

# 5. Run migrations
echo ""
echo "🗃  Running database migration..."
cd apps/api
npm run db:migrate
cd ../..

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "✅ Setup complete! Start the project with:"
echo ""
echo "  Terminal 1 → cd apps/api && npm run dev"
echo "  Terminal 2 → cd apps/api && npm run worker"
echo "  Terminal 3 → cd apps/web && npm run dev"
echo ""
echo "  Then open → http://localhost:5173"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
