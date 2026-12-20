import { defineConfig, devices } from "@playwright/test";

// E2E_PORT : un port par worktree, pour lancer plusieurs suites en parallèle.
const PORT = Number(process.env.E2E_PORT ?? 5180);

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}/opening-tierlist/`,
    trace: "retain-on-failure",
    launchOptions: { args: ["--mute-audio"] },
  },
  projects: [
    {
      name: "desktop",
      grep: /@desktop/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "mobile",
      grep: /@mobile/,
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}/opening-tierlist/`,
    reuseExistingServer: !process.env.CI,
  },
});
