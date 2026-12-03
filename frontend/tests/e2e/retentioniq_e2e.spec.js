import { test, expect, request } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const screenshotsDir = path.resolve(__dirname, '../../../phase9_evidence/screenshots');
const stateFile = path.resolve(__dirname, '../../../phase9_evidence/auth_state.json');

// Ensure screenshots dir exists
if (!fs.existsSync(screenshotsDir)) fs.mkdirSync(screenshotsDir, { recursive: true });

const timestamp = Date.now();
const testUser = {
  fullName: `E2E Tester ${timestamp}`,
  username: `e2etest_${timestamp}`,
  email: `e2e_${timestamp}@retentioniq.test`,
  phone: '+15559876543',
  password: 'Password123!'
};

const API = 'http://localhost:5000';

// ─── beforeAll: Register user via API, inject JWT into browser localStorage ─────
test.beforeAll(async ({ browser }) => {
  // 1. Register user via API (avoids browser form + terms checkbox complexity)
  const apiContext = await request.newContext({ baseURL: API });
  const regResp = await apiContext.post('/api/auth/register', {
    data: {
      fullName: testUser.fullName,
      username: testUser.username,
      email: testUser.email,
      phone: testUser.phone,
      password: testUser.password,
      confirmPassword: testUser.password
    }
  });
  if (!regResp.ok()) {
    const body = await regResp.json();
    throw new Error(`Registration failed (${regResp.status()}): ${JSON.stringify(body)}`);
  }
  const { token } = await regResp.json();
  await apiContext.dispose();

  // 2. Inject token into a real browser page and save storageState
  const ctx = await browser.newContext({ baseURL: 'http://localhost:5173' });
  const page = await ctx.newPage();
  await page.goto('/');
  await page.evaluate((t) => {
    localStorage.setItem('token', t);
  }, token);
  await ctx.storageState({ path: stateFile });
  await ctx.close();
});

// ─── Shared test options: reuse authenticated storageState ───────────────────────
const useAuth = () => ({ storageState: stateFile });

// ─────────────────────────────────────────────────────────────────────────────────
//  JOURNEY 1 — Dashboard view after login
// ─────────────────────────────────────────────────────────────────────────────────
test('Journey 1: Authenticated Dashboard View', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: 'http://localhost:5173', storageState: stateFile });
  const page = await ctx.newPage();
  await page.goto('/dashboard');
  await page.waitForURL(/.*dashboard/, { timeout: 15000 });
  await expect(page).toHaveURL(/.*dashboard/);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(screenshotsDir, '01_dashboard.png'), fullPage: true });
  await ctx.close();
});

// ─────────────────────────────────────────────────────────────────────────────────
//  JOURNEY 2 — Dataset Management & Upload Page
// ─────────────────────────────────────────────────────────────────────────────────
test('Journey 2: Dataset Management & Upload Page', async ({ browser }) => {
  test.setTimeout(90000);
  const ctx = await browser.newContext({ baseURL: 'http://localhost:5173', storageState: stateFile });
  const page = await ctx.newPage();

  // Datasets list
  await page.goto('/datasets');
  await expect(page).toHaveURL(/.*datasets/);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(screenshotsDir, '02_datasets_list.png'), fullPage: true });

  // Upload page
  await page.goto('/datasets/upload');
  await expect(page).toHaveURL(/.*datasets\/upload/);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(screenshotsDir, '03_dataset_upload_page.png'), fullPage: true });
  await ctx.close();
});

// ─────────────────────────────────────────────────────────────────────────────────
//  JOURNEY 3 — Risk Scoring & Analytics Pages
// ─────────────────────────────────────────────────────────────────────────────────
test('Journey 3: Risk Scoring & Analytics Pages', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: 'http://localhost:5173', storageState: stateFile });
  const page = await ctx.newPage();

  await page.goto('/ml/risk-score');
  await expect(page).toHaveURL(/.*ml\/risk-score/);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(screenshotsDir, '04_risk_score_page.png'), fullPage: true });

  await page.goto('/ml/analytics');
  await expect(page).toHaveURL(/.*ml\/analytics/);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(screenshotsDir, '05_analytics_page.png'), fullPage: true });
  await ctx.close();
});

// ─────────────────────────────────────────────────────────────────────────────────
//  JOURNEY 4 — Retention Action Center & Dashboard
// ─────────────────────────────────────────────────────────────────────────────────
test('Journey 4: Retention Action Center & Recommendations', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: 'http://localhost:5173', storageState: stateFile });
  const page = await ctx.newPage();

  await page.goto('/retention/actions');
  await expect(page).toHaveURL(/.*retention\/actions/);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(screenshotsDir, '06_retention_actions.png'), fullPage: true });

  await page.goto('/retention/dashboard');
  await expect(page).toHaveURL(/.*retention\/dashboard/);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(screenshotsDir, '07_retention_dashboard.png'), fullPage: true });
  await ctx.close();
});

// ─────────────────────────────────────────────────────────────────────────────────
//  JOURNEY 5 — Approval Center Governance View
// ─────────────────────────────────────────────────────────────────────────────────
test('Journey 5: Approval Center Governance View', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: 'http://localhost:5173', storageState: stateFile });
  const page = await ctx.newPage();

  await page.goto('/retention/approvals');
  await expect(page).toHaveURL(/.*retention\/approvals/);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(screenshotsDir, '08_approval_center.png'), fullPage: true });
  await ctx.close();
});

// ─────────────────────────────────────────────────────────────────────────────────
//  JOURNEY 6 — Background Automation Engine View
// ─────────────────────────────────────────────────────────────────────────────────
test('Journey 6: Background Automation Engine View', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: 'http://localhost:5173', storageState: stateFile });
  const page = await ctx.newPage();

  await page.goto('/retention/automation');
  await expect(page).toHaveURL(/.*retention\/automation/);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(screenshotsDir, '09_automation_engine.png'), fullPage: true });
  await ctx.close();
});

// ─────────────────────────────────────────────────────────────────────────────────
//  JOURNEY 7 — Outcomes & ROI Tracking
// ─────────────────────────────────────────────────────────────────────────────────
test('Journey 7: Closed-Loop Outcomes & ROI Tracking', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: 'http://localhost:5173', storageState: stateFile });
  const page = await ctx.newPage();

  await page.goto('/retention/outcomes');
  await expect(page).toHaveURL(/.*retention\/outcomes/);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(screenshotsDir, '10_outcomes_roi.png'), fullPage: true });
  await ctx.close();
});

// ─────────────────────────────────────────────────────────────────────────────────
//  JOURNEY 8 — Phase 7 Intelligence Pages
// ─────────────────────────────────────────────────────────────────────────────────
test('Journey 8: Phase 7 Advanced Retention Intelligence Pages', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: 'http://localhost:5173', storageState: stateFile });
  const page = await ctx.newPage();

  const routes = [
    { url: '/intelligence/optimization',    screenshot: '11_intelligence_optimization.png' },
    { url: '/intelligence/model-review',    screenshot: '12_intelligence_model_review.png' },
    { url: '/intelligence/experiments',     screenshot: '13_intelligence_experiments.png' },
    { url: '/intelligence/drift-monitoring',screenshot: '14_intelligence_drift_monitoring.png' },
  ];

  for (const { url, screenshot } of routes) {
    await page.goto(url);
    await expect(page).toHaveURL(new RegExp(url.replace(/\//g, '\\/').replace(/-/g, '[-]?')));
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(screenshotsDir, screenshot), fullPage: true });
  }
  await ctx.close();
});

// ─────────────────────────────────────────────────────────────────────────────────
//  JOURNEY 9 — Route Protection (unauthenticated access blocked)
// ─────────────────────────────────────────────────────────────────────────────────
test('Journey 9: Route Protection & Unauthorized Access Blocking', async ({ browser }) => {
  // Intentionally use NO storageState — clean unauthenticated context
  const ctx = await browser.newContext({ baseURL: 'http://localhost:5173' });
  const page = await ctx.newPage();

  await page.goto('/dashboard');
  // Route guard should redirect to /login
  await expect(page).toHaveURL(/.*login/, { timeout: 10000 });
  await page.screenshot({ path: path.join(screenshotsDir, '15_unauthorized_blocked.png'), fullPage: true });
  await ctx.close();
});
