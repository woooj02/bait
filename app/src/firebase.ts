import { initializeApp, type FirebaseApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";

const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FB_API_KEY,
  authDomain: env.VITE_FB_AUTH_DOMAIN,
  projectId: env.VITE_FB_PROJECT_ID,
  storageBucket: env.VITE_FB_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FB_MESSAGING_SENDER_ID,
  appId: env.VITE_FB_APP_ID,
};

export const cloudModelName: string = env.VITE_CLOUD_MODEL || "gemini-3.5-flash-lite";

/** Names of required config keys that are empty. */
export function missingConfig(): string[] {
  return Object.entries(firebaseConfig)
    .filter(([k, v]) => !v && k !== "storageBucket" && k !== "messagingSenderId")
    .map(([k]) => k);
}

/** True when this build has a real Firebase project, so cloud features can work. */
export function cloudConfigured(): boolean {
  return missingConfig().length === 0;
}

let app: FirebaseApp | null = null;

export function getFirebaseApp(): FirebaseApp {
  if (app) return app;
  // Without a project, the app still initialises so on-device inference (which never touches the network)
  // works through Firebase AI Logic; cloud features stay disabled and say so in the UI.
  app = initializeApp(cloudConfigured() ? firebaseConfig : { apiKey: "local-only", projectId: "local-only", appId: "local-only" });
  if (cloudConfigured() && env.VITE_APPCHECK_SITE_KEY) {
    if (env.DEV && env.VITE_APPCHECK_DEBUG_TOKEN) {
      // Local development only; the token lives in .env.local and is never committed or deployed.
      (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: string }).FIREBASE_APPCHECK_DEBUG_TOKEN = env.VITE_APPCHECK_DEBUG_TOKEN;
    }
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(env.VITE_APPCHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
  }
  return app;
}
