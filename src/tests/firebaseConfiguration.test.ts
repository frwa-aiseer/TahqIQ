import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { FIREBASE_CLIENT_ENV_KEYS, validateFirebaseClientEnv } from "../lib/firebaseConfig";

const validEnv = {
  VITE_FIREBASE_API_KEY: "AIzaTestClientKey01234567890123456789",
  VITE_FIREBASE_AUTH_DOMAIN: "project.firebaseapp.com",
  VITE_FIREBASE_PROJECT_ID: "project-id",
  VITE_FIREBASE_STORAGE_BUCKET: "project.appspot.com",
  VITE_FIREBASE_MESSAGING_SENDER_ID: "123456789",
  VITE_FIREBASE_APP_ID: "1:123456789:web:abcdef123456",
};

describe("Firebase client environment configuration", () => {
  it("returns an explicit Not Configured state when values are missing", () => {
    const result = validateFirebaseClientEnv({});
    expect(result.status).toBe("Not Configured");
    expect(result.config).toBeNull();
    expect(result.missingKeys).toEqual(FIREBASE_CLIENT_ENV_KEYS);
  });

  it("accepts a complete valid Vite client configuration", () => {
    const result = validateFirebaseClientEnv(validEnv);
    expect(result.status).toBe("Configured");
    expect(result.config).toMatchObject({ projectId: "project-id", authDomain: "project.firebaseapp.com" });
  });

  it("rejects placeholders and malformed Firebase identifiers", () => {
    const result = validateFirebaseClientEnv({
      ...validEnv,
      VITE_FIREBASE_API_KEY: "YOUR_FIREBASE_API_KEY",
      VITE_FIREBASE_AUTH_DOMAIN: "not a hostname",
      VITE_FIREBASE_MESSAGING_SENDER_ID: "sender-id",
      VITE_FIREBASE_APP_ID: "invalid-app-id",
    });
    expect(result.status).toBe("Not Configured");
    expect(result.invalidKeys).toEqual(expect.arrayContaining([
      "VITE_FIREBASE_API_KEY", "VITE_FIREBASE_AUTH_DOMAIN", "VITE_FIREBASE_MESSAGING_SENDER_ID", "VITE_FIREBASE_APP_ID",
    ]));
  });

  it("documents every required public client variable with blank placeholders", () => {
    const example = fs.readFileSync(path.resolve(process.cwd(), ".env.example"), "utf8");
    for (const key of FIREBASE_CLIENT_ENV_KEYS) expect(example).toContain(`${key}=`);
    expect(example).not.toMatch(/VITE_FIREBASE_(?:ADMIN|SERVICE_ACCOUNT|PRIVATE_KEY)/);
  });

  it("contains no built-in Firebase project fallback in application logic", () => {
    const source = fs.readFileSync(path.resolve(process.cwd(), "src/lib/firebase.ts"), "utf8");
    expect(source).not.toContain("defaultConfig");
    expect(source).not.toContain("tehqiq-applet");
    expect(source).not.toContain("AIzaSyDemoKey");
    expect(source).toContain("validateFirebaseClientEnv");
  });
});

import {resolveFirebaseEmulatorMode} from "../lib/firebaseConfig";
import {assertLocalEmulatorEnvironment} from "../server/localEmulatorPolicy";
it("allows explicit Firebase emulator mode only on loopback in exact UAT mode and demo project",()=>{
 const env={MODE:"tehqiq-uat",VITE_TEHQIQ_LOCAL_EMULATORS:"1",VITE_FIREBASE_PROJECT_ID:"demo-tehqiq"};
 expect(resolveFirebaseEmulatorMode(env,"127.0.0.1")).toEqual({requested:true,enabled:true});
 expect(resolveFirebaseEmulatorMode({...env,MODE:"production"},"127.0.0.1").enabled).toBe(false);
 expect(resolveFirebaseEmulatorMode(env,"production.example.com").enabled).toBe(false);
 expect(resolveFirebaseEmulatorMode({...env,VITE_FIREBASE_PROJECT_ID:"real-project"},"localhost").enabled).toBe(false);
});
it("server emulator token trust unavailable in production, nonloopback, mixed project or with credentials",()=>{
 const env={NODE_ENV:"test",FIREBASE_ADMIN_PROJECT_ID:"demo-tehqiq",FIREBASE_AUTH_EMULATOR_HOST:"127.0.0.1:9099",FIRESTORE_EMULATOR_HOST:"127.0.0.1:8080",FIREBASE_STORAGE_EMULATOR_HOST:"127.0.0.1:9199"};
 expect(()=>assertLocalEmulatorEnvironment(env)).not.toThrow();
 for(const bad of [{NODE_ENV:"production"},{FIREBASE_AUTH_EMULATOR_HOST:"8.8.8.8:9099"},{FIRESTORE_EMULATOR_HOST:undefined},{GCLOUD_PROJECT:"real-project"},{FIREBASE_ADMIN_PROJECT_ID:"real-project"},{GOOGLE_APPLICATION_CREDENTIALS:"real-key.json"},{OPENROUTER_API_KEY:"not-a-real-key"}])expect(()=>assertLocalEmulatorEnvironment({...env,...bad})).toThrow(/Local UAT/);
});
