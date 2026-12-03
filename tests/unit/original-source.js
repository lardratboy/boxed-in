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
 * @param {string} name  constant declared at column 0 as `const name = ...`: on one line, or
 *   an object or array literal over several lines (ending `};` or `];`)
 * @returns {unknown}
 */
export function loadOriginalConst(name) {
  const start = html.indexOf(`\nconst ${name} = `);
  if (start < 0) throw new Error(`original has no top-level const ${name}`);
  const line = html.slice(start, html.indexOf('\n', start + 1));
  let source;
  if (line.trimEnd().endsWith(';')) source = line; // one-line constant
  else if (html.startsWith(`\nconst ${name} = [`, start)) source = declaration(`const ${name} = [`, '\n];\n');
  else source = declaration(`const ${name} = {`, '\n};\n');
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
 * Load several top-level declarations into one shared scope, so they can call each other
 * and share the original's globals. `scope` supplies every free variable: reads and
 * assignments (e.g. `score += 50`) go to it, so a test can set and watch them. Names
 * `scope` does not have fall through to the real globals (Math, Set, ...).
 * @param {string[]} heads  declaration starts at column 0: `function name(` or `class Name {`
 * @param {Record<string, unknown>} scope
 * @param {string} [statements]  more of the original's source (see {@link originalSource}) to run
 *   in the same scope after the declarations, e.g. its top-level event handler wiring
 * @param {[string, string][]} [patches]  deliberate changes since 0.9, applied to the
 *   declarations' source: each [from, to] must occur exactly once (see {@link patchSource})
 * @returns {Record<string, any>}  each declaration by name
 */
export function loadOriginalDeclarations(heads, scope, statements = '', patches = []) {
  const names = heads.map((h) => h.match(/^(?:function|class)\s+(\w+)/)[1]);
  const source = patchSource(heads.map((h) => declaration(h)).join('\n'), patches) + '\n' + statements;
  const proxy = new Proxy(scope, {
    has: (target, key) => typeof key === 'string' && key in target,
  });
  // `with` is only allowed in sloppy mode, which new Function gives us.
  // eslint-disable-next-line no-new-func
  return new Function('scope', `with (scope) {\n${source}\nreturn { ${names.join(', ')} };\n}`)(proxy);
}

/**
 * {@link loadOriginalDeclarations} for functions only.
 * @param {string[]} names  functions declared at column 0 as `function name(`
 * @param {Record<string, unknown>} scope
 * @param {string} [statements]
 * @param {[string, string][]} [patches]
 * @returns {Record<string, Function>}
 */
export function loadOriginalFunctions(names, scope, statements = '', patches = []) {
  return loadOriginalDeclarations(names.map((n) => `function ${n}(`), scope, statements, patches);
}

/**
 * Apply deliberate changes to the original's source, so a differential test can compare a
 * module with "the original plus a documented fix". Each `from` must occur exactly once.
 * @param {string} source @param {[string, string][]} patches
 */
export function patchSource(source, patches) {
  for (const [from, to] of patches) {
    const count = source.split(from).length - 1;
    if (count !== 1) throw new Error(`patch target found ${count} times: ${from}`);
    source = source.replace(from, () => to);
  }
  return source;
}

/**
 * A verbatim region of the original's script: from the line that starts with `start` (at
 * column 0) through the end of the first line, at or after it, that starts with `last`.
 * @param {string} start @param {string} last
 */
export function originalSource(start, last) {
  const from = html.indexOf(`\n${start}`);
  if (from < 0) throw new Error(`original has no line starting ${start}`);
  const lastLine = html.indexOf(`\n${last}`, from);
  if (lastLine < 0) throw new Error(`original has no line starting ${last} after ${start}`);
  return html.slice(from + 1, html.indexOf('\n', lastLine + 1) + 1);
}
