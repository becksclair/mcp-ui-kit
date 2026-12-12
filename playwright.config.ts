import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  workers: process.env.CI ? 4 : undefined,
  use: {
    baseURL: "http://127.0.0.1:4173",
    channel: process.env.GITHUB_ACTIONS ? "chrome" : undefined,
    trace: process.env.CI ? "off" : "retain-on-failure",
    launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  },
  webServer: {
    command: "bun run vite preview tests --outDir dist-ui --host 127.0.0.1 --strictPort",
    port: 4173,
  },
});
