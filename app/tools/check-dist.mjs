// Fails the build if a secret from .env.local made it into the build (the App Check debug token is for localhost only).
// Usage: node tools/check-dist.mjs [dir] [--no-cloud]
//   --no-cloud (the Chrome extension): also fails if the Firebase project's API key or project ID is in the build,
//   which proves the extension has no cloud configuration and can only run Gemini Nano on the device.
import fs from "node:fs";
import path from "node:path";
const dir = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "dist";
const noCloud = process.argv.includes("--no-cloud");
const env = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
const names = noCloud ? ["VITE_APPCHECK_DEBUG_TOKEN", "VITE_FB_API_KEY", "VITE_FB_PROJECT_ID", "VITE_FB_APP_ID", "VITE_APPCHECK_SITE_KEY"] : ["VITE_APPCHECK_DEBUG_TOKEN"];
const secrets = [...env.matchAll(/^(VITE_\w+)=["']?([^"'\n]+)/gm)].map((m) => ({ name: m[1], value: m[2].trim() })).filter((s) => s.value && names.includes(s.name));
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]));
// The project ID is also the public hosting address (<id>.web.app), which the extension links to: that isn't config.
const holds = (text, s) => s.name === "VITE_FB_PROJECT_ID" ? text.replaceAll(`${s.value}.web.app`, "").replaceAll(`${s.value}.firebaseapp.com`, "").includes(s.value) : text.includes(s.value);
const leaks = files(dir).flatMap((f) => secrets.filter((s) => holds(fs.readFileSync(f, "utf8"), s)).map((s) => `${s.name} in ${f}`));
if (leaks.length) { console.error(`${noCloud ? "CLOUD CONFIG" : "SECRET"} IN BUILD, do not ship: ${leaks.join("; ")}`); process.exit(1); }
console.log(`${dir}/ checked: no ${noCloud ? "Firebase project values" : "secrets"} from .env.local (${secrets.length} checked)`);
