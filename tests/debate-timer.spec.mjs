import { test, expect } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appUrl = 'file://' + path.join(__dirname, '..', 'index.html');

async function openTimer(page) {
  await page.goto(appUrl);
  await page.waitForFunction(() => typeof window.__debateTest === 'object');
}

async function selectPm(page) {
  // Simson: index 1 is PM (index 0 is round prep)
  await page.evaluate(() => {
    window.__debateTest.selectSpeaker(1);
  });
}

test.describe('Debate timer classroom fixes', () => {
  test('language toggle preserves speaker and remaining time', async ({ page }) => {
    await openTimer(page);
    await selectPm(page);
    await page.evaluate(() => {
      const t = window.__debateTest;
      t.setMainRemainMs(177000);
      t.setIdle();
    });

    const before = await page.evaluate(() => ({
      idx: window.__debateTest.getActiveIdx(),
      remain: window.__debateTest.getMainRemain(),
      title: document.querySelector('#mainTitle')?.textContent,
    }));

    await page.click('#langBtn');
    await page.waitForTimeout(100);

    const after = await page.evaluate(() => ({
      idx: window.__debateTest.getActiveIdx(),
      remain: window.__debateTest.getMainRemain(),
      title: document.querySelector('#mainTitle')?.textContent,
    }));

    expect(after.idx).toBe(before.idx);
    expect(after.remain).toBe(before.remain);
    expect(after.title).not.toBe('Round Prep');
    expect(after.title).toMatch(/총리|PM/);
  });

  test('built-in format timing overrides persist and apply', async ({ page }) => {
    await openTimer(page);
    await page.evaluate(() => localStorage.clear());

    await page.reload();
    await page.waitForFunction(() => typeof window.__debateTest === 'object');

    await page.evaluate(() => {
      document.querySelector('#mainInput').value = '5:00';
      document.querySelector('#mainInput').dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForTimeout(100);

    await selectPm(page);
    const remain = await page.evaluate(() => window.__debateTest.getMainRemain());
    expect(remain).toBe(5 * 60 * 1000);

    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('debateFormatSettings') || '{}').SIMSON?.main
    );
    expect(stored).toBe('5:00');

    await page.reload();
    await page.waitForFunction(() => typeof window.__debateTest === 'object');
    await selectPm(page);
    const remainAfterReload = await page.evaluate(() => window.__debateTest.getMainRemain());
    expect(remainAfterReload).toBe(5 * 60 * 1000);
  });

  test('session restore survives reload (paused, time deducted)', async ({ page }) => {
    await openTimer(page);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForFunction(() => typeof window.__debateTest === 'object');

    await selectPm(page);
    await page.click('#startBtn');
    await page.waitForTimeout(2000);

    await page.reload();
    await page.waitForFunction(() => typeof window.__debateTest === 'object');
    await page.waitForTimeout(50);

    const restored = await page.evaluate(() => ({
      idx: window.__debateTest.getActiveIdx(),
      remain: window.__debateTest.getMainRemain(),
      running: window.__debateTest.isMainRunning(),
    }));

    expect(restored.idx).toBe(1);
    expect(restored.running).toBe(false);
    // 3:00 PM speech, ~2s elapsed before reload (paused on restore, no auto-bell)
    expect(restored.remain).toBeLessThan(178000);
    expect(restored.remain).toBeGreaterThan(170000);
  });
});