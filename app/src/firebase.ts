import { initializeApp, type FirebaseApp } from "firebase/app";
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from "firebase/app-check";

// Each value is read by its full name, never through `const env = import.meta.env`: that form makes Vite copy every
// VITE_ variable into the public bundle, including the App Check debug token. `npm run build` checks for it.
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FB_API_KEY,
  authDomain: import.meta.env.VITE_FB_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FB_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FB_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FB_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FB_APP_ID,
};

export const cloudModelName: string = import.meta.env.VITE_CLOUD_MODEL || "gemini-3.5-flash-lite";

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
let appCheck: AppCheck | null = null;

export function getFirebaseApp(): FirebaseApp {
  if (app) return app;
  // Without a project, the app still initialises so on-device inference (which never touches the network)
  // works through Firebase AI Logic; cloud features stay disabled and say so in the UI.
  app = initializeApp(cloudConfigured() ? firebaseConfig : { apiKey: "local-only", projectId: "local-only", appId: "local-only" });
  if (cloudConfigured() && import.meta.env.VITE_APPCHECK_SITE_KEY) {
    if (import.meta.env.DEV) {
      // Local development only: in a production build this whole block is removed, token included.
      const token = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN;
      if (token) (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: string }).FIREBASE_APPCHECK_DEBUG_TOKEN = token;
    }
    appCheck = initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(import.meta.env.VITE_APPCHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
  }
  return app;
}

/** Gets the App Check token before the first cloud call, which otherwise waits about 2.5 s for reCAPTCHA. Called
 *  only once the person has chosen a cloud feature, so a Gemini Nano player makes no request at all. */
export function warmAppCheck(): void {
  getFirebaseApp();
  if (appCheck) void getToken(appCheck).catch(() => {});
}
