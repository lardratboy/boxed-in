import { test, expect } from '@playwright/test';
import { blockAnalytics, collectPageErrors } from './helpers.js';

// Proves the toolchain can serve and drive the frozen prototype.
// Step 1.1 builds the golden-fixture capture on top of this.
test('original prototype boots with a full board', async ({ page }) => {
  await blockAnalytics(page);
  const errors = collectPageErrors(page);

  await page.goto('/original/boxed-in.html');

  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.locator('#score')).toHaveText(/^Score: [\d,]+$/);

  // Top-level `let`/`function` names in the original's classic script are reachable here.
  // 3 faces × 5 × 5 = 75 cubes once the board has settled.
  const settled = await page.evaluate(() => {
    /* global logicalCubes, snapshotBoard */
    return {
      cubes: logicalCubes.length,
      snapshotFilled: snapshotBoard().every((c) => c !== null),
    };
  });
  expect(settled).toEqual({ cubes: 75, snapshotFilled: true });

  expect(errors).toEqual([]);
});
