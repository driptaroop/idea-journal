# Idea Journal

Capture ideas, compare the evidence behind them and track what you decide to build. Each self-hosted installation has one owner and a private library.

![Idea Journal brand preview](brand/preview.png)

Start with [Docker](#run-with-docker), a [standalone executable](#run-a-standalone-executable) or a [source build](#build-the-packages). For a published version, download the file for your platform and its matching `.sha256` from the repository’s Releases page.

## How it works

A single Go process serves the UI, [API reference](http://127.0.0.1:8080/api/) and REST API. It stores records in SQLite and files on local disk. The app bundles its own fonts, scripts, styles and icons. It runs without internet access while your browser can reach the server.

## Run with Docker

Run the commands from the folder containing the Docker archive and checksum. If you are building from source, follow [Build the packages](#build-the-packages) first. On Linux ARM64, change `amd64` to `arm64` below.

```sh
sha256sum -c idea-journal-docker-linux-amd64.tar.sha256
docker load -i idea-journal-docker-linux-amd64.tar
docker run -d --name idea-journal --restart unless-stopped \
  -p 127.0.0.1:8080:8080 -v idea-journal-data:/data \
  --read-only --cap-drop=ALL idea-journal:local-amd64
```

Open [the application](http://127.0.0.1:8080/) and create the owner account. The first successful setup claims the installation. Keep access local until then. Check `docker logs idea-journal` if startup fails. Restart with `docker restart idea-journal`. The named volume holds the database and uploads, and must stay writable by container UID 65532.

For an HTTPS reverse proxy, keep the host port on loopback, preserve the original Host header and add `-listen 0.0.0.0:8080 -data /data -secure-cookie` after the image name. These flags replace the container defaults. The process serves plain HTTP. Use the HTTPS URL for sign-in when secure cookies are enabled.

## Run a standalone executable

Choose `idea-journal-linux-amd64`, `idea-journal-linux-arm64`, `idea-journal-darwin-arm64` for Apple Silicon, or `idea-journal-windows-amd64.exe`. Each has a matching `.sha256` file. From the directory containing the Linux AMD64 build, run

```sh
sha256sum -c idea-journal-linux-amd64.sha256
chmod +x idea-journal-linux-amd64
./idea-journal-linux-amd64 -data "$HOME/.idea-journal"
```

On macOS use `shasum -a 256 -c idea-journal-darwin-arm64.sha256`, then make the file executable and run it. On Windows check `Get-FileHash .\idea-journal-windows-amd64.exe` against its checksum and start `.\idea-journal-windows-amd64.exe -data "$HOME\.idea-journal"` in PowerShell. The executables are unsigned.

The default address is [127.0.0.1:8080](http://127.0.0.1:8080/). Use `-listen 127.0.0.1:8081` for a second installation with a separate data directory. Without `-data`, storage defaults to `.idea-journal` relative to the working directory. Reuse the same directory on restart. Each upload is limited to 32 MiB. External links remain references.

## Upgrade and recover

Stop the old server. Keep the old executable or container and a private copy of the complete stopped data directory or a volume snapshot. Before starting the new version, verify that the existing library file is named `idea-journal.db`. If it has an older filename, rename it in the stopped working copy. Leave `uploads/` beside it. Pass this directory explicitly with `-data` or mount the existing volume at `/data`. Starting with an empty directory opens first-time setup.

Sign in again after the name change. Replace any previous agent credentials in Agent access and update the companion skill and environment variables. New bearer secrets start with `idea_journal_`. Open Home at the same address in the original browser profile to recover drafts. Browsers that can list IndexedDB databases copy the current owner’s drafts once when there is a single matching earlier store. Keep the originals until you verify the copy. Browser preferences and prototype samples use new storage keys.

Start the new version against the same directory or volume. Never run two processes on the same data. The server migrates older databases at startup. Verify sign-in, a known Idea and an attachment. To roll back, stop the new server and restore both the previous executable or container and its matching data snapshot. Keep the failed installation separate until you verify the restore.

To reset the password, run the executable with `-reset-password` and the same `-data` path. For Docker, stop the container, run `docker run --rm -it -v idea-journal-data:/data idea-journal:local-amd64 -data /data -reset-password` with the matching image, then start the original container. This prompts for the new password and revokes existing browser sessions.

## Build the packages

Use Go 1.27, Node.js 24 or newer, npm and, for images, Docker with Buildx and Bash with sha256sum. From the repository root, run

```sh
npm ci
npm run release
bash scripts/docker.sh
```

The output directory is `build/release/`. Use `bash scripts/docker.sh arm64` or `bash scripts/docker.sh amd64` to build one image. To build just the local application, run `npm run build` then `./build/m6/idea-journal` from the repository root.

## Reading and comparing Ideas

In [Browse](http://127.0.0.1:8080/browse), select a row to preview its report on desktop. Use the up and down arrow keys to move through the list. **Open idea** opens the full report at its own URL. On a phone, tap the title to go straight to the report.

[Changes](http://127.0.0.1:8080/changes) groups unread agent edits by Idea. Previewing a group keeps it unread. Opening the report marks the updates available at that point as seen. If another finding arrives while you preview, choose **Load latest** to read it.

Press **N** to capture an Idea or **/** to focus search outside a text field. In a report, use **Implementation** for the plan. **More** opens Evaluation, Competition, Search demand and Files & mockups. Drop images into Mockups to add captions before upload.

Choose **Compare** to pick two to four Ideas. On a phone the default view groups the Ideas under each field. Choose **Side by side** for columns or **Show empty fields** to include fields missing from every selected Idea.

**Views** in Browse groups saved searches, filters and sorting. Choose **Save as new** to create a view. Change the search, filters or sorting to reveal **Reapply** and **Update view**. The ellipsis beside the view name contains **Delete view**. The shuffle icon beside the count opens a random Idea.

In **Research**, choose **Add finding**. Enter an optional topic, or choose a suggested topic. **Add metric** records a label, value, unit and optional period, currency, date and source. Earlier research notes appear in the same list, with their links and measurements preserved.

In the header, select the sun for Light, the moon for Dark or the monitor for System. The browser remembers the choice. Open Activity from the footer or the link beneath Daily activity on Home.

## Recover work and move data

- **Home → On this device** lists unfinished Idea captures, Idea edits, findings, search observations and competition assessments. The browser stores drafts and pending finding files in IndexedDB. They remain on this browser profile after sign-out and are separate from server data. Reconnect and sign in at the same address to resume. Clearing site data removes drafts. Opening the application from scratch still requires a server connection.
- Check rows in **Browse** to compare two to four Ideas or edit up to 100 together. Use **Tag**, **Status** or **More** to apply a bulk change, including priority, favorites or a move to Trash. Check the result for any failed rows.
- **Footer → [Trash](http://127.0.0.1:8080/trash)** lets you restore Ideas individually or together. Permanent deletion requires a separate confirmation per Idea. Trash has no automatic expiry.
- **Account → [Import and export](http://127.0.0.1:8080/transfer)** downloads the library or previews a file. Choose ZIP to include uploaded files, JSON for structured data without file bytes, or CSV for basic details. Use **Export Markdown** at the bottom of an Idea to read its research outside the app.

Exports contain private library data, including Trash and historical actor names. Store them privately. Account credentials, API tokens, sessions and local drafts stay on the original installation or device. Set up an owner on the destination before transferring a library.

Preview an import before applying it. For each conflict, skip the row, update the existing Idea or import a copy. Preview again after 30 minutes or if the destination changes. Allow up to 128 MiB per import, 256 MiB expanded per ZIP and 32 MiB per attachment. See [transfer details](api-spec/README.md#resilience-and-portability).

## Connect a research agent

Open the account menu → [Agent access](http://127.0.0.1:8080/agents). Create a separate named token for each agent. Read is the default. Add **Append only** to let a researcher save new findings and search demand observations without editing existing evidence. Set an expiration if appropriate.

Download the [companion skill](skills/idea-journal-research/SKILL.md) from Agent access. Install it as `idea-journal-research/SKILL.md` under your agent’s skills directory. For an agent on the same host, set `IDEA_JOURNAL_API_URL=http://127.0.0.1:8080/api/v1` in its environment. Store the one-time secret as `IDEA_JOURNAL_TOKEN` in the agent’s private configuration. Keep it out of prompts and source control. Revoke a lost token and issue a replacement.

Review agent edits on [Changes](http://127.0.0.1:8080/changes). Previewing a group keeps it unread. Opening the Idea acknowledges that snapshot across your signed-in sessions.

## Development

- `npm run build` generates Go and TypeScript bindings, bundles the UI and API reference, then builds the executable. Run it before using `go test ./...` under `backend/` on a fresh checkout. The embedded web directory and generated contract files are ignored.
- `npm test` rebuilds and runs Go tests, Go vet, [contract checks](api-spec/README.md#m0-checks), live Schemathesis checks and a Playwright Chromium workflow. Install uv and run `npx playwright install chromium` first. The live checks start independent processes with temporary databases.
- `npm run coverage` measures server and browser coverage and enforces the [minimums](docs/testing.md).
- `npm run prototype` starts the design prototype on port 5173. Its data and demo account are independent of the owner installation.

See the [contribution guide](CONTRIBUTING.md), [architecture decisions](docs/adr/), [security policy](SECURITY.md) and [release checklist](docs/publishing.md).

## License

Idea Journal is licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`). Third-party software, fonts, artwork and development tools retain their respective licenses.
