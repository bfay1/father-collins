#!/usr/bin/env bash
set -euo pipefail
export CLOUDSDK_CORE_DISABLE_PROMPTS=1

PROJECT_ID="father-collins"
REGION="us-east1"
SERVICE="father-collins"
REPO="site"
DRY_RUN=false

for arg in "$@"; do
  case "$arg" in
    --dry-run)
      DRY_RUN=true
      ;;
    *)
      echo "Unknown argument: $arg" >&2
      echo "Usage: $0 [--dry-run]" >&2
      exit 2
      ;;
  esac
done

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

for cmd in gcloud docker npm; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "${cmd} CLI is required." >&2
    exit 1
  fi
done

ACTIVE_ACCOUNT="$(gcloud auth list --filter=status:ACTIVE --format='value(account)' | head -n 1)"
if [[ -z "$ACTIVE_ACCOUNT" ]]; then
  echo "No active gcloud account. Run: gcloud auth login" >&2
  exit 1
fi

echo "Account: ${ACTIVE_ACCOUNT}"
echo "Target:  project=${PROJECT_ID} region=${REGION} service=${SERVICE} repo=${REPO}"

run_cmd() {
  if [[ "$DRY_RUN" == true ]]; then
    printf '[dry-run]'
    printf ' %q' "$@"
    printf '\n'
  else
    "$@"
  fi
}

PROJECT_NUMBER="$(gcloud projects describe "${PROJECT_ID}" --format='value(projectNumber)')"
ENABLED_APIS="$(gcloud services list --enabled --project="${PROJECT_ID}" --format='value(config.name)')"

EXISTING_URL=""
if grep -qx "run.googleapis.com" <<< "$ENABLED_APIS"; then
  EXISTING_URL="$(gcloud run services describe "${SERVICE}" --region="${REGION}" --project="${PROJECT_ID}" --format='value(status.url)' 2>/dev/null || true)"
fi

if [[ -z "${SITE_URL:-}" ]]; then
  if [[ -n "$EXISTING_URL" ]]; then
    SITE_URL="$EXISTING_URL"
  else
    SITE_URL="https://${SERVICE}-${PROJECT_NUMBER}.${REGION}.run.app"
  fi
fi
export SITE_URL
echo "Site URL: ${SITE_URL}"

run_cmd npm run build

REQUIRED_APIS=(
  "run.googleapis.com"
  "artifactregistry.googleapis.com"
)

MISSING_APIS=()
for api in "${REQUIRED_APIS[@]}"; do
  if ! grep -qx "$api" <<< "$ENABLED_APIS"; then
    MISSING_APIS+=("$api")
  fi
done

if [[ "${#MISSING_APIS[@]}" -gt 0 ]]; then
  run_cmd gcloud services enable "${MISSING_APIS[@]}" --project="${PROJECT_ID}"
fi

REPO_EXISTS=false
if [[ "$DRY_RUN" != true ]] || grep -qx "artifactregistry.googleapis.com" <<< "$ENABLED_APIS"; then
  if DESC_ERR="$(gcloud artifacts repositories describe "${REPO}" --location="${REGION}" --project="${PROJECT_ID}" --quiet 2>&1 >/dev/null)"; then
    REPO_EXISTS=true
  elif ! grep -qi "NOT_FOUND" <<< "$DESC_ERR"; then
    echo "$DESC_ERR" >&2
    exit 1
  fi
fi

if [[ "$REPO_EXISTS" != true ]]; then
  run_cmd gcloud artifacts repositories create "${REPO}" \
    --repository-format=docker \
    --location="${REGION}" \
    --description="Container images for the Rev. Raymond F. Collins monograph site" \
    --project="${PROJECT_ID}"
fi

IMAGE_TAG="$(date -u +%Y%m%d%H%M%S)"
if git rev-parse --short HEAD >/dev/null 2>&1; then
  IMAGE_TAG="$(git rev-parse --short HEAD)-${IMAGE_TAG}"
fi
REGISTRY="${REGION}-docker.pkg.dev"
IMAGE="${REGISTRY}/${PROJECT_ID}/${REPO}/${SERVICE}:${IMAGE_TAG}"

run_cmd docker build --platform linux/amd64 -t "${IMAGE}" .

if [[ "$DRY_RUN" == true ]]; then
  echo "[dry-run] docker login -u oauth2accesstoken --password-stdin https://${REGISTRY} && docker push ${IMAGE}"
else
  DOCKER_CFG="$(mktemp -d)"
  trap 'rm -rf "$DOCKER_CFG"' EXIT
  gcloud auth print-access-token | docker --config "$DOCKER_CFG" login -u oauth2accesstoken --password-stdin "https://${REGISTRY}" >/dev/null
  docker --config "$DOCKER_CFG" push "${IMAGE}"
fi

run_cmd gcloud run deploy "${SERVICE}" \
  --image="${IMAGE}" \
  --region="${REGION}" \
  --platform=managed \
  --allow-unauthenticated \
  --port=8080 \
  --min-instances=0 \
  --max-instances=3 \
  --memory=128Mi \
  --cpu=1 \
  --project="${PROJECT_ID}"

if [[ "$DRY_RUN" == true ]]; then
  echo "[dry-run] Would query service URL for ${SERVICE} in ${PROJECT_ID} (${REGION})."
else
  SERVICE_URL="$(gcloud run services describe "${SERVICE}" \
    --region="${REGION}" \
    --project="${PROJECT_ID}" \
    --format='value(status.url)')"
  echo "Deployed: ${SERVICE_URL}"
fi
