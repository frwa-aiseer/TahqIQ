/** Emulator credentials/tokens must never be accepted by a production server. */
export function assertLocalEmulatorEnvironment(env:NodeJS.ProcessEnv){
 if(env.NODE_ENV!=="test"||env.FIREBASE_ADMIN_PROJECT_ID!=="demo-tehqiq"||env.FIREBASE_AUTH_EMULATOR_HOST!=="127.0.0.1:9099"||env.FIRESTORE_EMULATOR_HOST!=="127.0.0.1:8080"||env.FIREBASE_STORAGE_EMULATOR_HOST!=="127.0.0.1:9199"||env.GOOGLE_APPLICATION_CREDENTIALS||env.FIREBASE_TOKEN||env.GEMINI_API_KEY||env.OPENROUTER_API_KEY||(env.GCLOUD_PROJECT&&env.GCLOUD_PROJECT!=="demo-tehqiq")||(env.GOOGLE_CLOUD_PROJECT&&env.GOOGLE_CLOUD_PROJECT!=="demo-tehqiq"))throw Error("Local UAT requires test mode, exact demo project and all loopback emulators without real credentials.");
}
