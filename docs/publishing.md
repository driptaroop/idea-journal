# Publishing Idea Journal

## First push

Use the clean source checkout on `main`. Review the tracked files and commit history before adding a remote. The repository should contain the app, tests, documentation and build tools. Keep working notes, editor settings, personal agent configurations, exports and installation data private. Never push a development history that contains private material.

```sh
git status --short
git log --oneline --all
git ls-files
npm ci
npx playwright install chromium
npm test
npm run coverage
```

When ready, sign in with GitHub CLI and [create a repository from this checkout](https://cli.github.com/manual/gh_repo_create). The following command uploads the current branch to a new **private** repository under the signed-in account.

```sh
gh repo create idea-journal --private --source=. --remote=origin --push
```

Before making the repository public, verify the [AGPLv3 license](../LICENSE) and review distribution terms and notices for bundled dependencies, fonts and artwork. Enable private vulnerability reporting where available. Review Actions permissions, runner availability and costs for the four platforms.

## Merge checks

After the first successful [Release checks](../.github/workflows/release.yml) run, [protect the default branch](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/managing-a-branch-protection-rule). Require a pull request and the **Coverage**, **linux-amd64**, **linux-arm64**, **darwin-arm64** and **windows-amd64** checks. Restrict creation and updates of `v*` tags to release maintainers. Verify that a failing check prevents merging. Branch and tag rules are repository settings.

The [coverage guide](testing.md) describes the minimums and reports. The native jobs build and exercise the packaged app, including startup and restart. Both Linux jobs test Docker, and Linux AMD64 runs the browser tests against the uninstrumented binary.

## Release a version

1. Confirm all checks are green on the intended commit on `main`. Review changes to the workflow and package contents.
2. Choose an unused version. For example, run `git tag -a v1.0.0 -m "Idea Journal v1.0.0"` on the approved commit and `git push origin refs/tags/v1.0.0`.
3. The tag push runs the complete workflow. Only the draft job receives write access. It waits for coverage and the four native jobs, downloads their artifacts, verifies six checksums and [creates a draft](https://cli.github.com/manual/gh_release_create) with generated notes. Manual workflow runs do not create releases.
4. In Releases, verify the draft tag and notes, especially any migration steps. Expect four executables, two Docker archives, their individual checksums, `SHA256SUMS` and `LICENSE`. Check that the release links to the complete corresponding source for the tagged build. Download the assets to an empty folder and run `sha256sum -c SHA256SUMS` on Linux. Follow the [installation guide](../README.md) with a disposable data directory.
5. Publish the draft manually after review. Keep the previous release available for rollback. If the run failed, inspect the logs and check for a partial draft before retrying. Never move a published tag.
