# Testing Idea Journal

Use Go 1.27, Node.js 24 or newer, npm, uv and Chromium. Run from the repository root. CI uses Node.js 26 on Ubuntu for coverage.

```sh
npm ci
npx playwright install chromium
npm test
npm run coverage
```

On a fresh Linux machine use `npx playwright install --with-deps chromium` to install browser system dependencies too. Use Bash on Linux or macOS for coverage. The tests launch temporary installations on loopback and use disposable browser contexts. They don't need an owner password or a running server.

## What runs

- `npm test` generates bindings, type-checks and builds the normal app. It runs Go tests and vet, validates OpenAPI, exercises the live server and runs component and browser workflows. Chromium checks accessibility and the production payload budget.
- `npm run test:components` renders isolated components in Chromium. It checks tag entry, icon filtering, charts and attachment interactions.
- `npm run contract:live` tests the built binary, including transfer between installations. Use `npm run build` first.
- `npm run coverage` regenerates the contract and builds separate instrumented copies of the frontend and backend. It runs Go tests, live API tests, component tests and app workflows. Payload size is only meaningful on the normal build.

## Required coverage

| Code | Minimum | Measurement |
| --- | ---: | --- |
| Handwritten Go | 85% | Statements across the module |
| Frontend | 85% | Statements |
| Frontend | 80% | Branches |

The [reporter](../scripts/coverage/report.mjs) compares the raw counts before rounding. A failed test, missing coverage or a missed minimum fails the command. Go package and executable profiles are merged by source block so each statement counts once. Only the generated API bindings in `backend/internal/api/contract.gen.go` are excluded from Go coverage.

Istanbul measures application and shared TypeScript and TSX plus the bundled theme script. Unvisited modules count toward the total. Type declarations, Vite configuration, development checks and the separate prototype are outside the application scope. Browser snapshots are merged once per document.

Open `build/coverage/summary.md` for the result, `backend.html` for Go and `frontend/index.html` for the frontend, all inside `build/coverage/`. The directory also contains `summary.json`, the Go profile `backend.out`, frontend JSON and LCOV. GitHub Actions writes the table to the job summary and retains the coverage artifact for 14 days.

When a check fails, inspect the missed paths and add a case with a meaningful assertion. Keep generated files and coverage reports out of commits.
