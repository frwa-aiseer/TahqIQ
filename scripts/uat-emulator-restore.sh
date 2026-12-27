#!/usr/bin/env bash
# Actual Firebase CLI local backup/restore drill. The temporary backup includes synthetic
# Auth records only; no archive leaves the host. No production data, IAM or deployment.
set -euo pipefail
cd "$(dirname "$0")/.."
test -x ./node_modules/.bin/firebase
umask 077
work="$(mktemp -d)"
cleanup(){ rm -rf -- "$work"; }
trap cleanup EXIT
unset GOOGLE_APPLICATION_CREDENTIALS FIREBASE_TOKEN GOOGLE_CLOUD_PROJECT GCLOUD_PROJECT GEMINI_API_KEY OPENROUTER_API_KEY HTTP_PROXY HTTPS_PROXY ALL_PROXY http_proxy https_proxy all_proxy npm_config_proxy npm_config_http_proxy npm_config_https_proxy TEHQIQ_DEPLOYMENT_MODE RAILWAY_PROJECT_ID RAILWAY_ENVIRONMENT_ID TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON TEHQIQ_FIREBASE_ADMIN_SERVICE_ACCOUNT_FILE FIREBASE_AUTH_EMULATOR_HOST FIRESTORE_EMULATOR_HOST FIREBASE_STORAGE_EMULATOR_HOST
export NODE_USE_ENV_PROXY=0 CI=1 NODE_ENV=test FIREBASE_ADMIN_PROJECT_ID=demo-tehqiq TEHQIQ_BIND_HOST=127.0.0.1 TEHQIQ_RESTORE_EXPECTATION="$work/expected.json"
check_ports(){ python3 - <<'PY'
import socket,time
ports=(3000,8080,9099,9199)
for attempt in range(10):
    try:
        for port in ports:
            with socket.socket() as s:
                s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
                s.bind(("127.0.0.1",port))
        break
    except OSError:
        if attempt==9:raise RuntimeError("Required isolated port remains occupied; do not stop or reuse unknown processes.")
        time.sleep(1)
PY
}
check_ports
./node_modules/.bin/firebase emulators:exec --only auth,firestore,storage --project demo-tehqiq --export-on-exit="$work/backup" 'node --import tsx scripts/uat-emulator-restore.ts seed'
# A manifest is independent of the backup directory. It verifies accidental byte
# corruption and exact inventory, not malicious replacement of both backup and manifest.
python3 - "$work" <<'PY'
import hashlib,json,pathlib,shutil,sys
work=pathlib.Path(sys.argv[1]);backup=work/"backup"; manifest=work/"inventory.json"
def inventory(root):
    result={}
    for p in sorted(root.rglob("*")):
        if p.is_symlink(): raise RuntimeError("Unexpected symlink")
        if p.is_file():
            b=p.read_bytes()
            result[p.relative_to(root).as_posix()]={"size":len(b),"sha256":hashlib.sha256(b).hexdigest()}
    return result
expected=inventory(backup)
assert expected and "firebase-export-metadata.json" in expected
metadata=json.loads((backup/"firebase-export-metadata.json").read_text())
assert {"auth","firestore","storage"} <= metadata.keys(),metadata.keys()
manifest.write_text(json.dumps(expected,sort_keys=True))
assert inventory(backup)==json.loads(manifest.read_text())
bad=work/"tampered";shutil.copytree(backup,bad)
p=bad/"firebase-export-metadata.json";p.write_bytes(p.read_bytes()+b"\n")
assert inventory(bad)!=json.loads(manifest.read_text()),"Corrupted copy accepted"
shutil.rmtree(bad)
print("PASS: official Auth/Firestore/Storage export present, complete file inventory",len(expected),"files; tampered copy rejected before import")
print("BACKUP_MANIFEST_SHA256",hashlib.sha256(manifest.read_bytes()).hexdigest())
PY
check_ports
./node_modules/.bin/firebase emulators:exec --only auth,firestore,storage --project demo-tehqiq --import="$work/backup" 'node --import tsx scripts/uat-emulator-restore.ts restore'
echo "Local emulator backup/restore drill completed. Inspect generation disposition; not a hosted or production backup acceptance."
