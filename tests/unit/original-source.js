/**
 * Load top-level functions and classes straight from the frozen prototype's source, so
 * unit tests can compare an extracted module against the code it came from
 * (differential testing). Free variables must be passed in as `deps`.
 */
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../original/boxed-in.html', import.meta.url), 'utf8');

/** Source of a top-level declaration starting with `head` at column 0, through its closing line. */
function declaration(head, end = '\n}\n') {
  const start = html.indexOf(`\n${head}`);
  if (start < 0) throw new Error(`original has no top-level ${head.trim()}`);
  return html.slice(start, html.indexOf(end, start) + end.length);
}

function evaluate(source, name, deps) {
  return new Function(...Object.keys(deps), `${source}\nreturn ${name};`)(...Object.values(deps));
}

/**
 * @param {string} name  function declared at column 0 as `function name(`
 * @param {Record<string, unknown>} [deps]  values for the function's free variables
 * @returns {Function}
 */
export function loadOriginalFunction(name, deps = {}) {
  return evaluate(declaration(`function ${name}(`), name, deps);
}

/**
 * @param {string} name  class declared at column 0 as `class name {`
 * @param {Record<string, unknown>} [deps]  values for the class's free variables
 * @returns {new (...args: any[]) => any}
 */
export function loadOriginalClass(name, deps = {}) {
  return evaluate(declaration(`class ${name} {`), name, deps);
}

/**
 * @param {string} name  object or array constant declared at column 0 as `const name = {`
 *   (ending `};`) or `const name = [` (ending `];`)
 * @returns {unknown}
 */
export function loadOriginalConst(name) {
  const source = html.includes(`\nconst ${name} = [`)
    ? declaration(`const ${name} = [`, '\n];\n')
    : declaration(`const ${name} = {`, '\n};\n');
  return evaluate(source, name, {});
}

/** A localStorage stand-in for classes that load or save in their constructor. */
export function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
    removeItem: (k) => { delete data[k]; },
    clear: () => { for (const k of Object.keys(data)) delete data[k]; },
  };
}

/**
 * Load several top-level functions into one shared scope, so they can call each other
 * and share the original's globals. `scope` supplies every free variable, as a Proxy-able
 * object: reads and assignments (e.g. `score += 50`) go to it, so a test can watch them.
 * Names `scope` does not have fall through to the real globals (Math, Set, ...).
 * @param {string[]} names  functions declared at column 0 as `function name(`
 * @param {Record<string, unknown>} scope
 * @returns {Record<string, Function>}
 */
export function loadOriginalFunctions(names, scope) {
  const source = names.map((n) => declaration(`function ${n}(`)).join('\n');
  const proxy = new Proxy(scope, {
    has: (target, key) => typeof key === 'string' && key in target,
  });
  // `with` is only allowed in sloppy mode, which new Function gives us.
  // eslint-disable-next-line no-new-func
  return new Function('scope', `with (scope) {\n${source}\nreturn { ${names.join(', ')} };\n}`)(proxy);
}
