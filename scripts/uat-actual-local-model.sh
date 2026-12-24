#!/usr/bin/env bash
# Isolated synthetic-only UAT, requiring predownloaded and verified official artifacts.
# Does not download models, contact cloud inference, configure production, or retain a server.
set -euo pipefail
cd "$(dirname "$0")/.."
cache="${TEHQIQ_LOCAL_MODEL_CACHE:?Provide directory containing the pinned model and CPU runtime archives}"
model="$cache/qwen2.5-0.5b-instruct-q4_k_m.gguf"
archive="$cache/llama-b5046-bin-ubuntu-x64.zip"
test "$(uname -m)" = x86_64
test "$(wc -c <"$model")" = 491400032
test "$(wc -c <"$archive")" = 28537350
printf '%s  %s\n' 74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db "$model" | sha256sum -c -
# Official GitHub CPU release did not publish an asset digest at acquisition.
# This exact locally recorded digest identifies the artifact evaluated.
printf '%s  %s\n' 10195e6ccc8ef5908e6d5842f9ca34389a22338b0d6ab618cfa0f909b461a28e "$archive" | sha256sum -c -
tmp="$(mktemp -d)"
pid=""
cleanup(){ if test -n "$pid"; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi; rm -rf -- "$tmp"; }
trap cleanup EXIT
python - "$archive" "$tmp" <<'PY'
import sys, pathlib, stat, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    for f in z.infolist():
        p=pathlib.PurePosixPath(f.filename)
        if p.is_absolute() or '..' in p.parts or stat.S_ISLNK(f.external_attr>>16):
            raise RuntimeError('Unsafe runtime archive path')
    assert z.testzip() is None
    z.extractall(sys.argv[2])
PY
chmod +x "$tmp/build/bin/llama-server"
unset GOOGLE_APPLICATION_CREDENTIALS FIREBASE_TOKEN GOOGLE_CLOUD_PROJECT GCLOUD_PROJECT GEMINI_API_KEY OPENROUTER_API_KEY HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy npm_config_proxy npm_config_http_proxy npm_config_https_proxy
export NODE_USE_ENV_PROXY=0 CI=1 NODE_ENV=test FIREBASE_ADMIN_PROJECT_ID=demo-tehqiq VITE_TEHQIQ_LOCAL_EMULATORS=1 VITE_FIREBASE_API_KEY=AIzaUATFixtureNotARealApiKey0123456789 VITE_FIREBASE_AUTH_DOMAIN=demo-tehqiq.firebaseapp.com VITE_FIREBASE_PROJECT_ID=demo-tehqiq VITE_FIREBASE_STORAGE_BUCKET=demo-tehqiq.appspot.com VITE_FIREBASE_MESSAGING_SENDER_ID=123456789 VITE_FIREBASE_APP_ID=1:123456789:web:uatfixture TEHQIQ_UAT_ACTUAL_LOCAL_MODEL=1
: "${FIREBASE_EMULATORS_PATH:?Precached emulator directory required}"
test -n "$(find "$FIREBASE_EMULATORS_PATH" -maxdepth 1 -name 'cloud-firestore-emulator-*.jar' -print -quit)"
test -n "$(find "$FIREBASE_EMULATORS_PATH" -maxdepth 1 -name 'cloud-storage-rules-runtime-*.jar' -print -quit)"
# Fail before launching if loopback port already responds; never reuse unknown service.
if curl -sS --max-time 1 http://127.0.0.1:18080/health >/dev/null 2>&1; then echo 'Local test port already occupied.' >&2; exit 1; fi
LD_LIBRARY_PATH="$tmp/build/bin" "$tmp/build/bin/llama-server" --version
LD_LIBRARY_PATH="$tmp/build/bin" "$tmp/build/bin/llama-server" -m "$model" --alias qwen2.5-0.5b-instruct-q4_k_m --host 127.0.0.1 --port 18080 -t 4 -ngl 0 -c 2048 -np 1 --seed 42 >"$tmp/llama.log" 2>&1 &
pid=$!
healthy=0
for _ in $(seq 1 40); do
  kill -0 "$pid" 2>/dev/null || { tail -10 "$tmp/llama.log"; exit 1; }
  if curl -fsS --max-time 1 http://127.0.0.1:18080/health 2>/dev/null; then healthy=1; break; fi
  sleep 1
done
test "$healthy" = 1
echo
npx --no-install firebase emulators:exec --only auth,firestore,storage --project demo-tehqiq 'node --import tsx scripts/uat-local.ts'
