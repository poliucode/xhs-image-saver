#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f .env ]]; then
  echo "Missing .env in $ROOT_DIR. Copy deploy/.env.docker.example to .env first."
  exit 1
fi

BUILD_FLAG=""
PROFILE_ARGS=()

for arg in "$@"; do
  case "$arg" in
    --build)
      BUILD_FLAG="--build"
      ;;
    --tunnel)
      PROFILE_ARGS+=(--profile tunnel)
      ;;
    --https)
      PROFILE_ARGS+=(--profile https)
      ;;
    *)
      echo "Unknown option: $arg"
      echo "Usage: $0 [--build] [--tunnel | --https]"
      exit 1
      ;;
  esac
done

if [[ -n "$BUILD_FLAG" ]]; then
  docker compose "${PROFILE_ARGS[@]}" up -d --build
else
  docker compose "${PROFILE_ARGS[@]}" pull server || true
  docker compose "${PROFILE_ARGS[@]}" up -d
fi

docker compose ps
