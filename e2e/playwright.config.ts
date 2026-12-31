import { defineConfig, devices } from "@playwright/test";

const CI = !!process.env.CI;

/** What it changes is of the whole app, and ends the logins of every other test */
const ALONE = /devices\.spec\.ts/;

export default defineConfig({
  testDir: "./tests",
  globalSetup: "./global-setup.ts",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: 2,
  reporter: CI
    ? [["list"], ["github"], ["html", { open: "never" }]]
    : [["list"]],
  use: {
    baseURL: process.env.WEB_URL ?? "http://localhost:5173",
    locale: "pt-BR",
    actionTimeout: 10_000,
    timezoneId: "America/Bahia",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH,
      // A microphone that always has something to say
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
      ],
    },
  },
  projects: [
    {
      name: "computer",
      testIgnore: ALONE,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
      },
    },
    { name: "phone", testIgnore: ALONE, use: devices["Pixel 7"] },
    {
      name: "alone",
      testMatch: ALONE,
      dependencies: ["computer", "phone"],
      use: devices["Pixel 7"],
    },
  ],
});
