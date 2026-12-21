# Automated releases

Each push to [`main`](https://github.com/driptaroop/idea-journal/tree/main) in the public repository starts [Release checks](../.github/workflows/release.yml). Pull requests and manual runs exercise the same checks without publishing. The private development workspace has no release role.

## Before merging

- Review the diff, including the lockfile, examples, workflow and package contents. Use descriptive commit subjects. The release changelog includes non-merge commits since the preceding version.
- Run the [test suite and coverage checks](testing.md). Run `bash scripts/test-publish.sh` on Linux to test the release process with temporary files and a local stand-in for GitHub.
- Check **Coverage**, **linux-amd64**, **linux-arm64**, **darwin-arm64** and **windows-amd64**. Require those checks in a branch ruleset if you want to enforce them before merging.
- For incompatible changes, document migration steps in the [upgrade guide](../README.md#upgrade-and-recover) before the merge.

## What gets published

Only the publish job has write access. It waits for the coverage gate and all four native jobs. The Linux jobs also exercise the Docker images. The [publishing script](../scripts/publish.sh) verifies each package against the checksum produced by its native build and targets the exact tested commit.

The first version is `v1.0.0`. Each subsequent release increments the previous stable patch number. Release jobs are serialized. A rerun of an already released commit or its ancestor exits without creating another tag. A partially uploaded draft can be resumed for the same commit.

The [latest release](https://github.com/driptaroop/idea-journal/releases/latest) contains four unsigned executables, two Docker archives, their individual checksums, `SHA256SUMS`, `LICENSE` and `CHANGELOG.md`. The release notes link to the corresponding source. [All releases](https://github.com/driptaroop/idea-journal/releases) form the project changelog.

## Recovery

If a check fails, fix the failure or rerun the affected job for a transient error. A failed publish leaves the last published release available. Inspect the Actions log and any draft before retrying. Never move a published tag. To verify a download on Linux, put all six packages and `SHA256SUMS` in an empty directory and run `sha256sum -c SHA256SUMS`.
