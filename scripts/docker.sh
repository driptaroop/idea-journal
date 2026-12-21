#!/usr/bin/env bash
set -euo pipefail

case "${1:-all}" in
  amd64|arm64) targets=("$1") ;;
  all) targets=(amd64 arm64) ;;
  *) echo "Usage: bash scripts/docker.sh [amd64|arm64|all]" >&2; exit 2 ;;
esac
for arch in "${targets[@]}"; do
  image="idea-journal:local-$arch"
  archive="idea-journal-docker-linux-$arch.tar"
  (cd build/release && sha256sum -c "idea-journal-linux-$arch.sha256")
  docker buildx build --platform "linux/$arch" --load -t "$image" .
  docker save --output "build/release/$archive" "$image"
  (cd build/release && sha256sum "$archive" > "$archive.sha256")
done
