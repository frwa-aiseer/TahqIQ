import { initializeApp, getApps, getApp, FirebaseApp } from "firebase/app";
import {
  getAuth,
  connectAuthEmulator,
  Auth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendEmailVerification,
  onAuthStateChanged,
  User
} from "firebase/auth";
import { initializeFirestore, Firestore,connectFirestoreEmulator } from "firebase/firestore";
import { getStorage, FirebaseStorage,connectStorageEmulator } from "firebase/storage";
import { validateFirebaseClientEnv,resolveFirebaseEmulatorMode } from "./firebaseConfig";

const viteEnv = (import.meta as ImportMeta & { env?: Record<string, unknown> }).env || {};
export const firebaseEmulatorMode=resolveFirebaseEmulatorMode(viteEnv,typeof window!=="undefined"?window.location.hostname:"");
export const firebaseConfiguration = firebaseEmulatorMode.requested&&!firebaseEmulatorMode.enabled?validateFirebaseClientEnv({}):validateFirebaseClientEnv(viteEnv);
export let firebaseStatus: "Configured" | "Not Configured" = firebaseConfiguration.status;

export let app: FirebaseApp | null = null;
export let auth: Auth | null = null;
export let db: Firestore | null = null;
export let storage: FirebaseStorage | null = null;

if (firebaseConfiguration.status === "Configured") {
  try {
    app = getApps().length === 0 ? initializeApp(firebaseConfiguration.config) : getApp();
    auth = getAuth(app);
    db = initializeFirestore(app,{ignoreUndefinedProperties:true});
    storage = getStorage(app);
    if(firebaseEmulatorMode.enabled){connectAuthEmulator(auth,"http://127.0.0.1:9099",{disableWarnings:true});connectFirestoreEmulator(db,"127.0.0.1",8080);connectStorageEmulator(storage,"127.0.0.1",9199);}
  } catch (error) {
    firebaseStatus = "Not Configured";
    console.warn("Firebase is Not Configured: client initialization failed.", error);
  }
} else {
  console.info("Firebase is Not Configured. Cloud authentication and persistence are disabled.");
}

export function getFirebaseServices(): { app: FirebaseApp; auth: Auth; db: Firestore; storage: FirebaseStorage } {
  if (!app || !auth || !db || !storage) {
    throw new Error("Firebase Not Configured: provide valid VITE_FIREBASE_* client environment values.");
  }
  return { app, auth, db, storage };
}

export {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendEmailVerification,
  onAuthStateChanged
};

export type { User };
