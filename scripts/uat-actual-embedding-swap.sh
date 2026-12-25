#!/usr/bin/env bash
# Actual synthetic-only dual local embedding model service plus existing genuine Qwen UAT.
# No downloads, external inference, user data or persistent service setup.
set -euo pipefail
cd "$(dirname "$0")/.."
cache="${TEHQIQ_EMBEDDING_CACHE:?Provide pinned BGE and E5 model cache and isolated CPU Python runtime}"
py="$cache/venv/bin/python"
test -x "$py"
unset GOOGLE_APPLICATION_CREDENTIALS FIREBASE_TOKEN GOOGLE_CLOUD_PROJECT GCLOUD_PROJECT GEMINI_API_KEY OPENROUTER_API_KEY HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy npm_config_proxy npm_config_http_proxy npm_config_https_proxy
export NODE_USE_ENV_PROXY=0 PYTHONDONTWRITEBYTECODE=1
export TEHQIQ_SEMANTIC_LOCAL_ENABLED=true TEHQIQ_SEMANTIC_LOCAL_ENDPOINT=http://127.0.0.1:17891 TEHQIQ_SEMANTIC_MODEL_ID=BAAI/bge-small-en-v1.5 TEHQIQ_SEMANTIC_MODEL_VERSION=5c38ec7c405ec4b44b94cc5a9bb96e735b38267a:828e1496d7fabb79cfa4dcd84fa38625c0d3d21da474a00f08db0f559940cf35 TEHQIQ_SEMANTIC_DIMENSION=384 TEHQIQ_SEMANTIC_KIND=General
export TEHQIQ_SEMANTIC_ALTERNATE_ENABLED=true TEHQIQ_SEMANTIC_ALTERNATE_LOCAL_ENDPOINT=http://127.0.0.1:17892 TEHQIQ_SEMANTIC_ALTERNATE_MODEL_ID=intfloat/e5-small-v2 TEHQIQ_SEMANTIC_ALTERNATE_MODEL_VERSION=ffb93f3bd4047442299a41ebb6fa998a38507c52:4b8205be2a3c5fc53c6534d76a2012064f7309c162b806f2889c6ec8ec4fdcba TEHQIQ_SEMANTIC_ALTERNATE_DIMENSION=384 TEHQIQ_SEMANTIC_ALTERNATE_KIND=General
export TEHQIQ_UAT_REAL_LOCAL_MODEL=1 TEHQIQ_UAT_REAL_LOCAL_SWAP=1
tmp="$(mktemp -d)"
pids=()
cleanup(){ for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; done; rm -rf -- "$tmp"; }
trap cleanup EXIT
for port in 17891 17892; do
 if curl -sS --max-time 1 "http://127.0.0.1:$port/" >/dev/null 2>&1; then echo "Local test port occupied." >&2; exit 1; fi
done
"$py" scripts/local-bge-embedding.py --model bge --cache "$cache/bge" --port 17891 >"$tmp/bge.log" 2>&1 & pids+=($!)
"$py" scripts/local-bge-embedding.py --model e5 --cache "$cache/e5" --port 17892 >"$tmp/e5.log" 2>&1 & pids+=($!)
ready=0
for _ in $(seq 1 40); do
 for pid in "${pids[@]}"; do kill -0 "$pid" 2>/dev/null || { cat "$tmp/"*.log; exit 1; }; done
 if grep -q 'ready on numeric loopback' "$tmp/bge.log" && grep -q 'ready on numeric loopback' "$tmp/e5.log"; then ready=1; break; fi
 sleep 1
done
test "$ready" = 1
cat "$tmp/"*.log
bash scripts/uat-actual-local-model.sh
