# Build the backend with Go and Chi

This supersedes the backend and packaging choices in [ADR 0004](0004-react-and-fastapi.md). React, TypeScript and Vite remain the frontend stack.

The owner chose Go before production implementation began. Go lets us build the API and compiled web assets into the [single executable](0002-embedded-deployment.md) we plan to distribute. The maintainer accepts learning Go in exchange for simpler packaging.

Use Chi v5 to route requests under `/api/v1`. Its route groups let us apply middleware to related endpoints and its handlers use Go's standard `net/http` interfaces. Keep business logic independent of Chi. Use SQLite with FTS5 for structured data and search, and the installation's filesystem for uploads.

## Consequences

Generate Go models, Chi routes and strict server interfaces with `oapi-codegen` from the [OpenAPI 3.1.0 contract](0003-openapi-contract.md). Maintain one contract for the Go server, TypeScript client and API reference. Preserve the difference between omitted fields and explicit nulls on partial updates.

Run the [contract checks](../../api-spec/README.md#m0-checks) when the contract or generator changes. Generated interfaces still require application validation, authentication, authorization and tests against a running server. Python remains a development dependency for Schemathesis only. The distributed application requires no Python runtime.
