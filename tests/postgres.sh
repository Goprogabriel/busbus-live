#!/usr/bin/env bash
set -euo pipefail

# Set BUSBUDS_TEST_DB to a fresh PostgreSQL 17+ test database with administrative access.
if [[ -z "${BUSBUDS_TEST_DB:-}" ]]; then
  printf '%s\n' 'Set BUSBUDS_TEST_DB to a disposable PostgreSQL test database.'
  exit 1
fi
psql "$BUSBUDS_TEST_DB" -v ON_ERROR_STOP=1 -f tests/postgres-roles.sql
for migration in supabase/migrations/*.sql; do
  psql "$BUSBUDS_TEST_DB" -v ON_ERROR_STOP=1 -f "$migration"
done
psql "$BUSBUDS_TEST_DB" -v ON_ERROR_STOP=1 -f tests/postgres.test.sql
