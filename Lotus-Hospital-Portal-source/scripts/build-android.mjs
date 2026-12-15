import { spawnSync } from "node:child_process";

const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim();

if (!serverUrl) {
  console.error("Set CAPACITOR_SERVER_URL to the deployed HTTPS portal URL before building the APK.");
  process.exit(1);
}

try {
  const parsedUrl = new URL(serverUrl);
  if (parsedUrl.protocol !== "https:") throw new Error("URL must use HTTPS.");
} catch (error) {
  console.error(`Invalid CAPACITOR_SERVER_URL: ${error.message}`);
  process.exit(1);
}

const isWindows = process.platform === "win32";
const gradle = isWindows ? "gradlew.bat" : "./gradlew";

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    shell: isWindows,
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run("npx", ["cap", "sync", "android"]);
run(gradle, ["assembleDebug"], { cwd: "android" });

console.log("APK created at android/app/build/outputs/apk/debug/app-debug.apk");