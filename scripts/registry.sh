# Sourced only by the main-branch release job.
image="ghcr.io/${GITHUB_REPOSITORY,,}"

login_registry() {
  printf '%s' "$GH_TOKEN" | docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin
}

verify_index() {
  docker buildx imagetools inspect --raw "$image:$1" | python3 -c '
import json, sys
platforms = [entry["platform"] for entry in json.load(sys.stdin)["manifests"]]
if sorted((p["os"], p["architecture"]) for p in platforms) != [("linux", "amd64"), ("linux", "arm64")]:
    sys.exit("Expected Linux AMD64 and ARM64 images")
'
}

publish_images() {
  # Use the archives tested by the native jobs, without rebuilding.
  local tag=$1 arch local_image
  for arch in amd64 arm64; do
    local_image="idea-journal:local-$arch"
    docker load --input "dist/idea-journal-docker-linux-$arch.tar"
    test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$local_image")" = "linux/$arch"
    docker tag "$local_image" "$image:$tag-$arch"
    docker push --platform "linux/$arch" "$image:$tag-$arch"
  done
  docker buildx imagetools create --tag "$image:$tag" "$image:$tag-amd64" "$image:$tag-arm64"
  verify_index "$tag"
}

promote_latest() {
  docker buildx imagetools create --tag "$image:latest" "$image:$1"
}
