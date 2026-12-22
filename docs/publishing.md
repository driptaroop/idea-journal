# Automated releases

Each push to [`main`](https://github.com/driptaroop/idea-journal/tree/main) in the public repository starts [Release checks](../.github/workflows/release.yml). Pull requests and manual runs exercise the same checks without publishing. The private development workspace has no release role.

## Before merging

- Review the diff, including the lockfile, examples, workflow and package contents. Use descriptive commit subjects. The release changelog includes non-merge commits since the preceding version.
- Run the [test suite and coverage checks](testing.md). Run `bash scripts/test-publish.sh` on Linux to test the release process with temporary files and a local stand-in for GitHub.
- Check **Coverage**, **linux-amd64**, **linux-arm64**, **darwin-arm64** and **windows-amd64**. The public branch ruleset requires all five checks and an up-to-date review branch.
- For incompatible changes, document migration steps in the [upgrade guide](../README.md#upgrade-and-recover) before the merge.

## Owner approval

Open a pull request targeting `main`. The branch ruleset has no bypass actors. It requires a pull request, resolved conversations, the five CI checks, the **Owner approval** job and a successful deployment to the protected `owner-approval` environment.

Once CI passes, `driptaroop` reviews the diff and opens **Review deployments** on the workflow run. Select **owner-approval** and approve only the revision you intend to merge. This permissionless job records approval and runs no project code. A push to the review branch creates a fresh check and approval request.

GitHub [does not allow PR authors to approve their own reviews](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/approving-a-pull-request-with-required-reviews). The [environment reviewer](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) is the owner, including for owner-authored pull requests. Admin bypass is disabled. PRs opened before this workflow was introduced must update their branch with the new workflow.

## What gets published

Only the publish job has write access. It waits for the coverage gate and all four native jobs. The Linux jobs also exercise the Docker images. The [publishing script](../scripts/publish.sh) verifies each package against the checksum produced by its native build and targets the exact tested commit.

The first version is `v1.0.0`. Each subsequent release increments the previous stable patch number. Release jobs are serialized. A rerun of an already released commit or its ancestor exits without creating another tag. A partially uploaded draft can be resumed for the same commit.

The [latest release](https://github.com/driptaroop/idea-journal/releases/latest) contains four unsigned executables, two Docker archives, their individual checksums, `SHA256SUMS`, `LICENSE` and `CHANGELOG.md`. The release notes link to the corresponding source. [All releases](https://github.com/driptaroop/idea-journal/releases) form the project changelog.

## GitHub Container Registry

The publish job uses the temporary GitHub Actions token with `packages: write`. The [registry script](../scripts/registry.sh) loads each verified Docker archive, checks the OS and architecture and pushes the two images. It verifies the versioned multi-platform index before publishing the release, then promotes that index to `ghcr.io/driptaroop/idea-journal:latest`. A retry of the latest released commit can finish a failed promotion.

**One-time setup after the first image push** · GitHub [defaults new packages to private](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry). In the [package settings](https://github.com/users/driptaroop/packages/container/idea-journal/settings), change visibility to **Public**. Confirm that a signed-out client can pull both the release tag and `latest`. The repository and package have separate visibility settings.

## Recovery

If a check fails, fix the failure or rerun the affected job for a transient error. If a registry upload fails before publication, the previous release and `latest` remain available. Inspect the Actions log and any draft before retrying. Never move a published tag. To verify a download on Linux, put all six packages and `SHA256SUMS` in an empty directory and run `sha256sum -c SHA256SUMS`.
