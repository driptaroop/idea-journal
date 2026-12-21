# Use one hand-authored OpenAPI contract for the web UI and coding agents

The web UI and coding agents need the same application capabilities. We maintain the REST contract in `api-spec/` before implementing either side, so frontend and backend work can proceed independently and clients can target a stable API. The hand-authored OpenAPI 3.1.0 contract is authoritative for server interfaces, client generation and Schemathesis checks.

## Considered options

We considered OpenAPI 3.2. The current requirements need no features specific to that version. We originally chose 3.1.0 for FastAPI compatibility and retained it after verifying the [Go and Chi](0006-go-and-chi.md) and TypeScript generators against the contract.

## Consequences

Changes to application behavior that affect the API start in the contract. Regenerate the Go interfaces and TypeScript types together and check the registered routes against the contract.
