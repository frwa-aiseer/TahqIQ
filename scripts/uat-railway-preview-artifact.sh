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
# Default path is still a fresh build-stage lock install. Explicit partial rehearsal
# may reuse verified installed versions when a dev-only native postinstall is blocked.
case "${TEHQIQ_PREINSTALLED_BUILD_DEPS:-0}" in
  0) (cd "$tmp/build"; npm ci --include=dev --no-audit --no-fund) ;;
  1)
    node - <<'JS'
const fs=require('node:fs'),path=require('node:path'),lock=require('./package-lock.json').packages;
let verified=0,optionalAbsent=0;
for(const [p,entry] of Object.entries(lock)){
 if(!p.startsWith('node_modules/'))continue;
 const file=path.join(p,'package.json');
 if(!fs.existsSync(file)){
  if(entry.optional){optionalAbsent++;continue;}
  throw Error('Required locked build package missing: '+p);
 }
 if(JSON.parse(fs.readFileSync(file,'utf8')).version!==entry.version)throw Error('Locked build version mismatch: '+p);
 verified++;
}
if(!verified)throw Error('No installed locked packages verified.');
console.log('PARTIAL BUILD-STAGE PROOF: verified',verified,'installed lockfile versions;',optionalAbsent,'platform-optional absent; no fresh dev install or byte-integrity claim.');
JS
    ln -s "$repo/node_modules" "$tmp/build/node_modules"
    ;;
  *) echo "TEHQIQ_PREINSTALLED_BUILD_DEPS must be 0 or 1." >&2; exit 1 ;;
esac
(cd "$tmp/build"; npm run build; cp dist/release-artifact.json "$tmp/first-manifest.json"; npm run build; cmp "$tmp/first-manifest.json" dist/release-artifact.json; rm -f dist/server.cjs.map)
cp -R "$tmp/build/dist" "$tmp/runtime/"
cp "$tmp/build/assets/csl/"*.csl "$tmp/runtime/assets/csl/"
(cd "$tmp/runtime"; NODE_ENV=production npm ci --omit=dev --no-audit --no-fund)
test ! -e "$tmp/runtime/src" && test ! -e "$tmp/runtime/dist/server.cjs.map" && test ! -e "$tmp/runtime/node_modules/firebase-tools"
node --import tsx "$repo/scripts/railway-preview-smoke.ts" "$tmp/runtime"
