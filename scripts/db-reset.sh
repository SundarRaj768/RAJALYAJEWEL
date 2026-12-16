#!/usr/bin/env bash
# Recreates a local test database and applies: Supabase shim (local only) + migrations + seed.
# Usage: PGHOST=/tmp/pg PGPORT=54329 scripts/db-reset.sh [dbname]
set -euo pipefail
DB=${1:-aurum_test}
cd "$(dirname "$0")/.."
psql -U postgres -v ON_ERROR_STOP=1 -q -d postgres -c "drop database if exists $DB with (force);" -c "create database $DB;"
psql -U postgres -v ON_ERROR_STOP=1 -q -d "$DB" -f supabase/tests/00_local_supabase_shim.sql
for f in supabase/migrations/*.sql; do psql -U postgres -v ON_ERROR_STOP=1 -q -d "$DB" -f "$f"; done
psql -U postgres -v ON_ERROR_STOP=1 -q -d "$DB" -f supabase/seed.sql
psql -U postgres -v ON_ERROR_STOP=1 -q -d "$DB" -f supabase/seed_studio.sql
echo "database $DB ready"
