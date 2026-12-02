/**
 * Load a top-level function straight from the frozen prototype's source, so unit tests
 * can compare an extracted module against the code it came from (differential testing).
 * Only for self-contained functions; free variables must be passed in as `deps`.
 */
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../original/boxed-in.html', import.meta.url), 'utf8');

/**
 * @param {string} name   function name, declared at column 0 as `function name(`
 * @param {Record<string, unknown>} [deps]  values for the function's free variables
 * @returns {Function}
 */
export function loadOriginalFunction(name, deps = {}) {
  const start = html.indexOf(`\nfunction ${name}(`);
  if (start < 0) throw new Error(`original has no top-level function ${name}`);
  const end = html.indexOf('\n}\n', start) + 3;
  const source = html.slice(start, end);
  return new Function(...Object.keys(deps), `${source}\nreturn ${name};`)(...Object.values(deps));
}
