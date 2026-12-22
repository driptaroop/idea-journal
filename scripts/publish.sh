#!/usr/bin/env bash
# Run only in the serialized main-branch publish job.
set -euo pipefail
test "${GITHUB_EVENT_NAME}" = push
test "${GITHUB_REF}" = refs/heads/main
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
source "$(dirname "$0")/registry.sh"

# Select the latest stable version. A retry or a slow earlier build must
# never replace an existing release or make an older build the latest.
previous=$(gh release list --exclude-drafts --exclude-pre-releases --limit 1 \
  --json tagName --jq '.[0].tagName // ""')
tag=v1.0.0
range=$GITHUB_SHA
if [[ -n "$previous" ]]; then
  [[ $previous =~ ^v([0-9]+)\.([0-9]+)\.([0-9]+)$ ]] || { echo "Unexpected release tag $previous"; exit 1; }
  tag="v${BASH_REMATCH[1]}.${BASH_REMATCH[2]}.$((BASH_REMATCH[3] + 1))"
  if git merge-base --is-ancestor "$GITHUB_SHA" "$previous"; then
    # A retry after publication can finish a failed latest update. Never roll back.
    if [[ $(git rev-parse "$previous^{commit}") == "$GITHUB_SHA" ]]; then
      login_registry
      verify_index "$previous"
      promote_latest "$previous"
    fi
    echo "$GITHUB_SHA is already included in $previous."
    exit 0
  fi
  git merge-base --is-ancestor "$previous" "$GITHUB_SHA"
  range="$previous..$GITHUB_SHA"
fi

url="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY"
{
  echo "## Idea Journal $tag"
  echo
  echo 'On **Apple Silicon** (M1 and later), download `idea-journal-darwin-arm64`.'
  echo "See the [installation guide]($url/blob/$tag/README.md#install) for all platforms."
  echo
  echo "Pull $image:$tag with Docker or Podman on Linux AMD64 or ARM64."
  echo
  echo '### Changelog'
  echo
  git log --no-merges --format="- %s ([%h]($url/commit/%H))" "$range"
  echo
  if [[ -n "$previous" ]]; then
    echo "[Compare $previous to $tag]($url/compare/$previous...$tag)"
  fi
  echo "[Corresponding source]($url/archive/refs/tags/$tag.tar.gz)"
} > dist/CHANGELOG.md

files=(idea-journal-{linux-amd64,linux-arm64,darwin-arm64,windows-amd64.exe,docker-linux-amd64.tar,docker-linux-arm64.tar})
(
  cd dist
  test -s LICENSE
  for file in "${files[@]}"; do
    test -s "$file"
    sha256sum "$file" | diff - "$file.sha256"
  done
  sha256sum "${files[@]}" > SHA256SUMS
)

# A network failure during upload may leave a draft. Resume only our own
# draft for this exact commit. Never replace a published tag.
draft=$(gh release list --limit 100 --json tagName,isDraft --jq ".[] | select(.isDraft and .tagName == \"$tag\") | .tagName")
if [[ -z "$draft" ]]; then
  if git show-ref --verify --quiet "refs/tags/$tag"; then
    echo "Tag $tag already exists without a matching published release."
    exit 1
  fi
  gh release create "$tag" --draft --target "$GITHUB_SHA" --title "Idea Journal $tag" --notes-file dist/CHANGELOG.md
else
  test "$(gh release view "$tag" --json targetCommitish --jq .targetCommitish)" = "$GITHUB_SHA"
fi
gh release upload "$tag" --clobber "${files[@]/#/dist/}" dist/*.sha256 dist/{SHA256SUMS,LICENSE,CHANGELOG.md}
login_registry
publish_images "$tag"
gh release edit "$tag" --draft=false --latest --notes-file dist/CHANGELOG.md
promote_latest "$tag"
echo "Published [$tag]($url/releases/tag/$tag)" >> "$GITHUB_STEP_SUMMARY"
