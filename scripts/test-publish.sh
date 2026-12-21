#!/usr/bin/env bash
# Exercise the release policy in a disposable repository without GitHub credentials.
set -euo pipefail
script="$PWD/scripts/publish.sh"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
git init -q -b main
git config user.name "Release test"
git config user.email "release@example.invalid"
git commit -qm "Initial version" --allow-empty
export GITHUB_EVENT_NAME=push GITHUB_REF=refs/heads/main GITHUB_REPOSITORY=example/journal
export GITHUB_SERVER_URL=https://github.com GITHUB_STEP_SUMMARY="$work/summary"
export GITHUB_SHA
GITHUB_SHA=$(git rev-parse HEAD)
mkdir dist
(
  cd dist
  echo License > LICENSE
  for file in idea-journal-{linux-amd64,linux-arm64,darwin-arm64,windows-amd64.exe,docker-linux-amd64.tar,docker-linux-arm64.tar}; do
    echo "$file" > "$file"
    sha256sum "$file" > "$file.sha256"
  done
)

# A local stub records the writes and rejects unexpected calls.
gh() {
  case "$1 $2" in
    "release list")
      if [[ "$3" = --exclude-drafts ]]; then echo "${PREVIOUS:-}"; else echo "${DRAFT:-}"; fi ;;
    "release view") echo "$GITHUB_SHA" ;;
    "release create"|"release upload"|"release edit") echo "$*" >> calls ;;
    *) exit 1 ;;
  esac
}
export -f gh
bash "$script"
grep -q "create v1.0.0 --draft --target $GITHUB_SHA" calls
grep -q "upload v1.0.0 .*dist/idea-journal-darwin-arm64" calls
grep -q 'edit v1.0.0 --draft=false' calls
grep -q "Initial version" dist/CHANGELOG.md
(cd dist && sha256sum --check SHA256SUMS)
git tag v1.0.0
export PREVIOUS=v1.0.0
: > calls
bash "$script"
test ! -s calls

git commit -qm 'Support offline drafts' --allow-empty
GITHUB_SHA=$(git rev-parse HEAD)
bash "$script"
grep -q 'edit v1.0.1 --draft=false' calls
grep -q 'Support offline drafts' dist/CHANGELOG.md
if grep -q 'Initial version' dist/CHANGELOG.md; then exit 1; fi
: > calls
DRAFT=v1.0.1 bash "$script"
test "$(wc -l < calls)" -eq 2
grep -q 'edit v1.0.1 --draft=false' calls

: > calls
if GITHUB_EVENT_NAME=pull_request bash "$script"; then exit 1; fi
if GITHUB_REF=refs/heads/topic bash "$script"; then exit 1; fi
echo corrupt >> dist/idea-journal-darwin-arm64
if bash "$script" > /dev/null; then exit 1; fi
test ! -s calls
echo "Verified first release, retries, changelog, push guards and damaged artifacts."
