#!/usr/bin/env bash
# Reproduce Dockerfile stages without a container engine: fresh npm lock installs, exact source and runtime allowlists.
# Synthetic public identifiers only; no live Firebase auth, paid model, account or network endpoint.
set -euo pipefail
cd "$(dirname "$0")/.."
repo="$(pwd)"
tmp="$(mktemp -d)"
cleanup(){ rm -rf -- "$tmp"; }
trap cleanup EXIT
mkdir -p "$tmp/build/assets/csl" "$tmp/build/scripts" "$tmp/runtime/assets/csl"
cp package.json package-lock.json index.html tsconfig.json vite.config.ts server.ts "$tmp/build/"
cp -R src "$tmp/build/"
cp scripts/create-release-manifest.ts "$tmp/build/scripts/"
cp assets/csl/chicago-author-date.csl assets/csl/ieee.csl "$tmp/build/assets/csl/"
cp package.json package-lock.json "$tmp/runtime/"
unset GOOGLE_APPLICATION_CREDENTIALS FIREBASE_TOKEN FIREBASE_ADMIN_PROJECT_ID GOOGLE_CLOUD_PROJECT GCLOUD_PROJECT GEMINI_API_KEY OPENROUTER_API_KEY TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON NPM_TOKEN NODE_AUTH_TOKEN
for key in $(env | cut -d= -f1 | grep '^VITE_' || true); do unset "$key"; done
export VITE_FIREBASE_API_KEY="AIza$(printf 'x%.0s' {1..35})" VITE_FIREBASE_AUTH_DOMAIN=synthetic-railway-fixture.firebaseapp.com VITE_FIREBASE_PROJECT_ID=synthetic-railway-fixture VITE_FIREBASE_STORAGE_BUCKET=synthetic-railway-fixture.firebasestorage.app VITE_FIREBASE_MESSAGING_SENDER_ID=123456789 VITE_FIREBASE_APP_ID=1:123456789:web:abcdef
(cd "$tmp/build"; npm ci --include=dev --no-audit --no-fund; npm run build; cp dist/release-artifact.json "$tmp/first-manifest.json"; npm run build; cmp "$tmp/first-manifest.json" dist/release-artifact.json; rm -f dist/server.cjs.map)
cp -R "$tmp/build/dist" "$tmp/runtime/"
cp "$tmp/build/assets/csl/"*.csl "$tmp/runtime/assets/csl/"
(cd "$tmp/runtime"; NODE_ENV=production npm ci --omit=dev --no-audit --no-fund)
test ! -e "$tmp/runtime/src" && test ! -e "$tmp/runtime/dist/server.cjs.map" && test ! -e "$tmp/runtime/node_modules/firebase-tools"
node --import tsx "$repo/scripts/railway-preview-smoke.ts" "$tmp/runtime"
