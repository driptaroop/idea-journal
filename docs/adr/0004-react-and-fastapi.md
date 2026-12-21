# Build the web UI with React and Vite and the API with Python and FastAPI

> [ADR 0006](0006-go-and-chi.md) supersedes the backend and packaging decisions below. The frontend decision remains in effect.

The private UI loads Ideas created after the application was built. React with Vite lets the browser resolve those routes from a bundled application without running a separate rendering server. We chose Python and FastAPI for the backend, accepting a packaging step to deliver the standalone executable.

## Considered options

- Next.js supports static export, but Idea URLs with identifiers unknown at build time would require a different routing approach or a server runtime.
- Go would simplify executable distribution but introduce a new language for the maintainer.
- Kotlin and Spring Boot offer the deepest existing familiarity. Python and FastAPI were also familiar and provide a direct path to Python research tools for the automation planned in v2.

## Consequences

The executable needs to include the Python runtime, application dependencies and compiled web assets. The [hand-authored OpenAPI contract](0003-openapi-contract.md) remains authoritative even when FastAPI's generated description differs from it.
