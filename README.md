<p align="center">
  <a href="docs/images/library.png"><img src="docs/images/cover.png" width="100%" alt="Idea Journal — A self-hosted library for ideas, evidence and decisions. Desktop library preview and mobile review reminders."></a>
</p>

<p align="center">
  <a href="https://driptaroop.github.io/idea-journal/">Product page</a> &nbsp; · &nbsp;
  <a href="#install"><strong>Get started</strong></a> &nbsp; · &nbsp;
  <a href="#tour">Product tour</a> &nbsp; · &nbsp;
  <a href="docs/README.md">Documentation</a> &nbsp; · &nbsp;
  <a href="api-spec/README.md">API</a> &nbsp; · &nbsp;
  <a href="https://github.com/driptaroop/idea-journal/releases">Releases</a>
</p>

<p align="center">
  <a href="https://github.com/driptaroop/idea-journal/actions/workflows/release.yml"><img alt="Release checks" src="https://github.com/driptaroop/idea-journal/actions/workflows/release.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/driptaroop/idea-journal/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/driptaroop/idea-journal?label=release&amp;labelColor=203f3b&amp;color=186859"></a>
  <a href="#containers"><img alt="Container images for AMD64 and ARM64" src="https://img.shields.io/badge/ghcr.io-amd64%20%C2%B7%20arm64-ffb477?labelColor=203f3b"></a>
  <a href="LICENSE"><img alt="GNU AGPL version 3" src="https://img.shields.io/badge/license-AGPLv3-186859?labelColor=203f3b"></a>
</p>

**Idea Journal** helps you decide what to build. Start with a link, a quote or a rough thought. Keep interviews, measurements and objections alongside it. When you revisit the idea, you can see what changed and why you made your decision.

One owner, one private library. A single Go executable serves the web app and [interactive API](http://127.0.0.1:8080/api/). Records live in SQLite and uploads stay on disk. Fonts, icons and scripts are bundled, so your browser only needs a connection to your server.

## Install

| Choose your setup | Start here |
| --- | --- |
| Containers | [Docker](#run-with-docker) · [Podman](#run-with-podman) · [Compose](#compose) |
| Standalone executable | [macOS](#macos-on-apple-silicon) · [Linux and Windows](#run-a-standalone-executable) |
| Development | [Build from source](#build-the-packages) · [Tests and coverage](docs/testing.md) |

## Containers

The [GitHub Container Registry image](https://github.com/driptaroop/idea-journal/pkgs/container/idea-journal) supports Linux AMD64 and ARM64. Docker and Podman choose the matching image, including on Apple Silicon. Pick **one** of the four launch methods below.

### Run with Docker

```sh
docker run -d --name idea-journal --restart unless-stopped \
  -p 127.0.0.1:8080:8080 -v idea-journal-data:/data \
  --read-only --cap-drop=ALL ghcr.io/driptaroop/idea-journal:latest
```

### Run with Podman

```sh
podman run -d --name idea-journal --restart unless-stopped \
  -p 127.0.0.1:8080:8080 -v idea-journal-data:/data \
  --read-only --cap-drop=ALL ghcr.io/driptaroop/idea-journal:latest
```

### Compose

Use the included [compose.yaml](compose.yaml) from the project root, or save this file as `compose.yaml` in an empty directory.

```yaml
services:
  journal:
    image: ghcr.io/driptaroop/idea-journal:${IDEA_JOURNAL_VERSION:-latest}
    ports:
      - "127.0.0.1:8080:8080"
    volumes:
      - journal-data:/data
    read_only: true
    cap_drop: [ALL]
    restart: unless-stopped

volumes:
  journal-data:
    name: idea-journal-data
```

**Docker Compose**

```sh
docker compose pull
docker compose up -d
docker compose logs -f journal
```

**Podman Compose** requires a [Compose provider](https://docs.podman.io/en/latest/markdown/podman-compose.1.html) such as `podman-compose`.

```sh
podman compose pull
podman compose up -d
podman compose logs -f journal
```

**First launch** · Open [localhost:8080](http://127.0.0.1:8080/) and create your owner account. The first successful setup claims the installation. Keep access local until then.

**Storage** · The named volume `idea-journal-data` holds the database and uploads. Keep it writable by UID 65532. Docker and Podman maintain separate volume stores. Stop the service with `docker compose down` or `podman compose down`. Adding `--volumes` removes the data.

**Versions** · Replace `:latest` with a published container tag to pin a build. For Compose, set `IDEA_JOURNAL_VERSION` in your shell or a local `.env` file. Follow the [upgrade guide](#upgrade-and-recover) before pulling a new version.

<details>
<summary><strong>HTTPS reverse proxy and offline installation</strong></summary>

Keep the host port on loopback and preserve the original Host header. For an HTTPS proxy, add `-listen 0.0.0.0:8080 -data /data -secure-cookie` after the image name. Those flags replace the container defaults. The process serves plain HTTP. Use the HTTPS URL for sign-in when secure cookies are enabled.

Without registry access, download the [release archive and checksum](https://github.com/driptaroop/idea-journal/releases/latest) and load the image locally. Change `amd64` to `arm64` on ARM64. Use `podman load` for Podman.

```sh
sha256sum -c idea-journal-docker-linux-amd64.tar.sha256 && \
docker load -i idea-journal-docker-linux-amd64.tar
```

Then use the matching `run` command above with `idea-journal:local-amd64` in place of the registry image.

</details>

## Run a standalone executable

Choose a file by **operating system first**, then processor. Download the matching checksum alongside the executable or archive. [See all release files](https://github.com/driptaroop/idea-journal/releases/latest).

| Your system | Download | Verify |
| --- | --- | --- |
| **macOS · Apple Silicon** (M1, M2, M3 and later) | [macOS ARM64](https://github.com/driptaroop/idea-journal/releases/latest/download/idea-journal-darwin-arm64) | [SHA-256](https://github.com/driptaroop/idea-journal/releases/latest/download/idea-journal-darwin-arm64.sha256) |
| Linux · Intel or AMD 64-bit | [Linux AMD64](https://github.com/driptaroop/idea-journal/releases/latest/download/idea-journal-linux-amd64) | [SHA-256](https://github.com/driptaroop/idea-journal/releases/latest/download/idea-journal-linux-amd64.sha256) |
| Linux · ARM64 | [Linux ARM64](https://github.com/driptaroop/idea-journal/releases/latest/download/idea-journal-linux-arm64) | [SHA-256](https://github.com/driptaroop/idea-journal/releases/latest/download/idea-journal-linux-arm64.sha256) |
| Windows · Intel or AMD 64-bit | [Windows x64](https://github.com/driptaroop/idea-journal/releases/latest/download/idea-journal-windows-amd64.exe) | [SHA-256](https://github.com/driptaroop/idea-journal/releases/latest/download/idea-journal-windows-amd64.exe.sha256) |
| Docker · AMD64 | [Docker archive](https://github.com/driptaroop/idea-journal/releases/latest/download/idea-journal-docker-linux-amd64.tar) | [SHA-256](https://github.com/driptaroop/idea-journal/releases/latest/download/idea-journal-docker-linux-amd64.tar.sha256) |
| Docker · ARM64 | [Docker archive](https://github.com/driptaroop/idea-journal/releases/latest/download/idea-journal-docker-linux-arm64.tar) | [SHA-256](https://github.com/driptaroop/idea-journal/releases/latest/download/idea-journal-docker-linux-arm64.tar.sha256) |

Run these commands from the download directory. For a build from source, see [Build the packages](#build-the-packages). These executables are unsigned.

### macOS on Apple Silicon

```sh
shasum -a 256 -c idea-journal-darwin-arm64.sha256 && \
chmod +x idea-journal-darwin-arm64 && \
./idea-journal-darwin-arm64 -data "$HOME/.idea-journal"
```

> [!TIP]
> Seeing `exec format error` on a Mac? Darwin is the macOS build. Both Linux and macOS can run on ARM64, but Linux executables use the ELF format and macOS uses Mach-O.

<details>
<summary><strong>Linux on AMD64 or ARM64</strong></summary>

```sh
case "$(uname -m)" in
  x86_64) binary=idea-journal-linux-amd64 ;;
  aarch64|arm64) binary=idea-journal-linux-arm64 ;;
  *) echo "Build from source for this processor" && exit 1 ;;
esac
sha256sum -c "$binary.sha256" && chmod +x "$binary" && "./$binary" -data "$HOME/.idea-journal"
```

</details>

<details>
<summary><strong>Windows x64 in PowerShell</strong></summary>

```powershell
$expected = (Get-Content .\idea-journal-windows-amd64.exe.sha256).Split(' ')[0]
if ((Get-FileHash .\idea-journal-windows-amd64.exe).Hash -ne $expected) { throw "Checksum mismatch" }
.\idea-journal-windows-amd64.exe -data "$HOME\.idea-journal"
```

</details>

Open **[Idea Journal](http://127.0.0.1:8080/)** and create your owner account. Keep the installation on loopback until setup is complete. Always use the same data directory when you restart.

The default address is [127.0.0.1:8080](http://127.0.0.1:8080/). Use `-listen 127.0.0.1:8081` for a second installation with a separate data directory. Without `-data`, storage defaults to `.idea-journal` relative to the working directory. Reuse the same directory on restart. Each upload is limited to 32 MiB. External links remain references.

## Build the packages

For a native build, install Go 1.27, Node.js 24 or newer and npm. From the repository root, run

```sh
npm ci
npm run build
./build/m6/idea-journal -data "$HOME/.idea-journal"
```

On Windows, start `./build/m6/idea-journal.exe`. To compile all four platforms, use `npm run release`. On an Apple Silicon Mac the matching executable is `./build/release/idea-journal-darwin-arm64`.

For Docker archives run `bash scripts/docker.sh` after `npm run release`. This requires Docker with Buildx, Bash and `sha256sum`. Pass `arm64` or `amd64` to build one image. Find all packages under `build/release/`.

## Tour

| **Review what changed** | **Record what you learned** |
| --- | --- |
| [![Home in dark mode with daily activity, upcoming reviews and a resurfaced idea](docs/images/home.png)](docs/images/home.png) | [![A research finding about why participants stopped logging purchases](docs/images/research.png)](docs/images/research.png) |
| Track activity, revisit a neglected idea or pick up a scheduled review. | Connect findings to interviews, attach files and record measurements. Keep open questions in the to-do list. |

### Decide what to build

Compare two to four ideas side by side. Check supporting evidence, objections and costs, then save the reason for your decision and outline the implementation.

[![Three ideas compared by supporting evidence and research metrics](docs/images/compare.png)](docs/images/compare.png)

### Take it with you

Use the same library on your phone. Capture a link, look up an idea or write a finding while the conversation is fresh.

<p align="center">
  <img width="30%" src="docs/images/mobile-home.png" alt="Review reminders and daily activity on mobile">
  <img width="30%" src="docs/images/mobile-library.png" alt="Browse and filter ideas on mobile">
  <img width="30%" src="docs/images/mobile-research.png" alt="Read and add research findings on mobile">
</p>

*All screenshots use fictional data. A new installation starts with an empty library.*

## Reading and comparing Ideas

In [Browse](http://127.0.0.1:8080/browse), select a row to preview its report on desktop. Use the up and down arrow keys to move through the list. **Open idea** opens the full report at its own URL. On a phone, tap the title to go straight to the report.

[Changes](http://127.0.0.1:8080/changes) groups unread agent edits by Idea. Previewing a group keeps it unread. Opening the report marks the updates available at that point as seen. If another finding arrives while you preview, choose **Load latest** to read it.

Browse shows an Idea’s tags under its title and status. Open the Idea to see its purposes, each with a distinct icon.

Use **Competition → Add competitor** to record pricing, strengths, weaknesses and sources for one Idea. Editing or removing a competitor leaves other Ideas unchanged. On upgrade, linked competitors become independent copies, including those in Trash. Unlinked records from the old catalog remain in the database’s `retired_competitors` table for recovery only. They are excluded from exports. Back up the data directory before upgrading.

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

Download [idea-journal-research.skill](https://driptaroop.github.io/idea-journal/skills/idea-journal-research.skill) or use **Download companion skill** in Agent access for the version bundled with your installation. Import the package if your agent supports `.skill` files. Otherwise extract it as a ZIP into your agent’s skills directory. Rename the extension to `.zip` first if needed.

Keep the [complete folder](skills/idea-journal-research/) together. After extraction, `idea-journal-research/SKILL.md` should sit alongside `references/`, `assets/`, `scripts/` and `agents/`. When upgrading a single-file installation, replace the whole skill folder. The optional lookup helper uses Python 3 and the standard library.

For an agent on the same host, set `IDEA_JOURNAL_API_URL=http://127.0.0.1:8080/api/v1` in its environment. Store the one-time secret as `IDEA_JOURNAL_TOKEN` in the agent’s private configuration. Keep it out of prompts and source control. Revoke a lost token and issue a replacement.

Review agent edits on [Changes](http://127.0.0.1:8080/changes). Previewing a group keeps it unread. Opening the Idea acknowledges that snapshot across your signed-in sessions.

## Upgrade and recover

Stop the old server. Keep the old executable or container and a private copy of the complete stopped data directory or a volume snapshot. Before starting the new version, verify that the existing library file is named `idea-journal.db`. If it has an older filename, rename it in the stopped working copy. Leave `uploads/` beside it. Pass this directory explicitly with `-data` or mount the existing volume at `/data`. Starting with an empty directory opens first-time setup.

Sign in again after the name change. Replace any previous agent credentials in Agent access and update the companion skill and environment variables. New bearer secrets start with `idea_journal_`. Open Home at the same address in the original browser profile to recover drafts. Browsers that can list IndexedDB databases copy the current owner’s drafts once when there is a single matching earlier store. Keep the originals until you verify the copy. Browser preferences and prototype samples use new storage keys.

Start the new version against the same directory or volume. Never run two processes on the same data. The server migrates older databases at startup. Verify sign-in, a known Idea and an attachment. To roll back, stop the new server and restore both the previous executable or container and its matching data snapshot. Keep the failed installation separate until you verify the restore.

To reset the password, run the executable with `-reset-password` and the same `-data` path. For Docker, stop the container and use its existing image to reset the password. Run `docker run --rm -it -v idea-journal-data:/data "$(docker inspect --format '{{.Image}}' idea-journal)" -data /data -reset-password` for a container named `idea-journal`, then restart the original container. This prompts for the new password and revokes existing browser sessions.

## Development

- `npm run build` generates Go and TypeScript bindings, bundles the UI and API reference, then builds the executable. Run it before using `go test ./...` under `backend/` on a fresh checkout. The embedded web directory and generated contract files are ignored.
- `npm test` rebuilds and runs Go tests, Go vet, [contract checks](api-spec/README.md#m0-checks), live Schemathesis checks and a Playwright Chromium workflow. Install uv and run `npx playwright install chromium` first. The live checks start independent processes with temporary databases.
- `npm run coverage` measures server and browser coverage and enforces the [minimums](docs/testing.md).
- `npm run prototype` starts the design prototype on port 5173. Its data and demo account are independent of the owner installation.

See the [contribution guide](CONTRIBUTING.md), [architecture decisions](docs/adr/), [security policy](SECURITY.md) and [release process](docs/publishing.md).

## License

Idea Journal is licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`). Third-party software, fonts, artwork and development tools retain their respective licenses.
