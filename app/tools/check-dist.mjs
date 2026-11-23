// Fails the build if a secret from .env.local made it into dist/ (the App Check debug token is for localhost only).
import fs from "node:fs";
import path from "node:path";
const env = fs.existsSync(".env.local") ? fs.readFileSync(".env.local", "utf8") : "";
const secrets = [...env.matchAll(/^(VITE_APPCHECK_DEBUG_TOKEN)=["']?([^"'\n]+)/gm)].map((m) => ({ name: m[1], value: m[2].trim() })).filter((s) => s.value);
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const leaks = files("dist").flatMap((f) => secrets.filter((s) => fs.readFileSync(f, "utf8").includes(s.value)).map((s) => `${s.name} in ${f}`));
if (leaks.length) { console.error(`SECRET IN BUILD, do not deploy: ${leaks.join("; ")}`); process.exit(1); }
console.log(`dist/ checked: no secrets from .env.local (${secrets.length} checked)`);
