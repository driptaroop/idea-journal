#!/usr/bin/env bash
# Keep instrumented clients and executables out of the release directory.
set -euo pipefail
cd "$(dirname "$0")/../.."
npm run contract:go
export JOURNAL_COVERAGE="$PWD/build/coverage"
mkdir -p "$JOURNAL_COVERAGE"
work=$(mktemp -d "$JOURNAL_COVERAGE/run.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
export COVER_WORK="$work"
mkdir -p "$work/counters" "$work/build/contract"
cp build/contract/openapi.json "$work/build/contract/"
cp -R backend frontend api-spec skills "$work/"
node scripts/coverage/instrument.mjs
(
  cd "$work"
  mkdir -p build/m6
  vite build frontend/app --config frontend/app/vite.config.ts
  cd backend
  go test -count=1 -covermode=atomic -coverpkg=./... -coverprofile="$work/tests.out" ./...
  go build -buildvcs=false -cover -coverpkg=./... -covermode=atomic -o "$work/server" ./cmd/idea-journal
)
export GOCOVERDIR="$work/counters" IDEA_JOURNAL_BINARY="$work/server"
npm run contract:live
(
  cd "$work"
  node frontend/tests/check-components.mjs
  node frontend/app/check.mjs
)
go tool covdata textfmt -i="$GOCOVERDIR" -o="$work/runtime.out"
node scripts/coverage/report.mjs
