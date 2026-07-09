// 🎭 Configuration Playwright E2E — MIP
//    Cible l'app Docker déjà lancée sur http://localhost:8080 (web → api).
//    Lancement visuel (fenêtre navigateur) :
//        npx playwright test e2e/patient-flow.spec.js --headed
//    Le ralenti (slowMo) est piloté par la variable SLOWMO (défaut 1000 ms) pour
//    « regarder » le scénario se dérouler pas à pas.
/* global process */
import { defineConfig, devices } from '@playwright/test';

const SLOWMO = Number(process.env.SLOWMO || 1000);

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE || 'http://localhost:8080',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    // slowMo ralentit chaque action → visible à l'œil nu en mode --headed.
    launchOptions: { slowMo: SLOWMO },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
});
