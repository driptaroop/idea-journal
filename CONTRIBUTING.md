# Contributing to Idea Journal

Start with the [local build](README.md#build-the-packages) and [test guide](docs/testing.md). The [glossary](GLOSSARY.md) and [architecture decisions](docs/adr/) explain the domain and design choices.

1. Push a review branch and open a pull request against `main`. Keep each pull request focused. Describe the user-visible change or the failure you reproduced.
2. Add a regression test for a fix. For API changes, update the [OpenAPI source](api-spec/openapi.yaml), examples and live checks together. Regenerate bindings with `npm run build`.
3. Format changed Go files with `gofmt`. Use the repository’s Prettier version for frontend code.
4. Run `npm test` and `npm run coverage`. Include the results and any platform limitations. Use synthetic data for screenshots and examples.
5. Check the diff for tokens, exported libraries, databases, uploads, private paths and generated artifacts.

Direct pushes to `main` are blocked, including for maintainers. Keep the branch up to date, resolve review threads and wait for CI. The repository owner then [approves the tested revision](docs/publishing.md#owner-approval).

Follow the [security policy](SECURITY.md) for sensitive reports.
