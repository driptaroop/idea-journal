# Ship the application with embedded storage and a bundled web UI

We chose a single executable that serves the compiled frontend and REST API, distributed on its own and in a single Docker container. Each installation serves one owner, so SQLite with FTS5 and local file storage let the owner run the application without managing PostgreSQL, a search service or an object store. The same packaging supports a future desktop wrapper.

## Consequences

The frontend and backend can be developed independently, but the production UI must run from bundled assets. A ZIP export must pair the structured data with the uploaded files it references. Concurrent edits from the owner and coding agents still need conflict detection.
