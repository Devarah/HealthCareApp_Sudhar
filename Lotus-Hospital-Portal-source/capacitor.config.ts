import type { CapacitorConfig } from "@capacitor/cli";

const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim();
const parsedServerUrl = serverUrl ? new URL(serverUrl) : undefined;

if (parsedServerUrl && parsedServerUrl.protocol !== "https:") {
  throw new Error("CAPACITOR_SERVER_URL must use HTTPS.");
}

const config: CapacitorConfig = {
  appId: "com.lotushospital.portal",
  appName: "Lotus Hospital",
  webDir: "capacitor-web",
  ...(parsedServerUrl
    ? {
        server: {
          url: parsedServerUrl.toString(),
          cleartext: false,
          allowNavigation: [parsedServerUrl.hostname],
        },
      }
    : {}),
};

export default config;