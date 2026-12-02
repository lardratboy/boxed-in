/**
 * Shared Playwright helpers.
 */

/** Block third-party analytics so test runs never count as real visits. */
export async function blockAnalytics(page) {
  await page.route('https://cdn.counter.dev/**', (route) => route.abort());
}

/** Collect uncaught page errors; assert on the returned array at the end of a test. */
export function collectPageErrors(page) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}
