/**
 * Panel polish (2.14): Escape closes the panel on top (ui/escape.js), and a panel's list fades at
 * the bottom while it has more below (ui/scroll-fade.js). The page's side, with real keys and
 * scrolling, is in tests/e2e/panels.spec.js.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { SCROLL_FADE } from '../../src/config.js';
import { BLOCKING_OVERLAYS } from '../../src/ui/dom.js';
import { ESCAPE_ORDER, closerOnTop } from '../../src/ui/escape.js';
import { connectKeyboard } from '../../src/ui/keyboard.js';
import { SCROLL_FADE_IDS, hasMoreBelow } from '../../src/ui/scroll-fade.js';

const root = new URL('../../', import.meta.url);
const html = readFileSync(new URL('index.html', root), 'utf8');
const css = readdirSync(new URL('src/styles/', root)).filter((f) => f.endsWith('.css'))
  .map((f) => readFileSync(new URL(`src/styles/${f}`, root), 'utf8')).join('\n');

/** The z-index the stylesheets give an id's own rule (`#id {`), or null. */
function zIndex(id) {
  const rule = css.match(new RegExp(`#${id}\\s*\\{([^}]*)\\}`));
  const z = rule?.[1].match(/z-index:\s*(\d+)/);
  return z ? Number(z[1]) : null;
}
const pagePosition = (id) => html.indexOf(`id="${id}"`);

describe('Escape closes the panel on top', () => {
  it('knows every overlay that blocks the board, and each one\'s closing button is in the page', () => {
    expect(ESCAPE_ORDER.map(([o]) => o).sort()).toEqual([...BLOCKING_OVERLAYS].sort());
    for (const [overlay, closer] of ESCAPE_ORDER) {
      expect(pagePosition(overlay), overlay).toBeGreaterThan(0);
      expect(pagePosition(closer), closer).toBeGreaterThan(0);
    }
  });

  it('goes top first, as the page stacks them: higher z-index first, then later in the page first', () => {
    const stacked = ESCAPE_ORDER.map(([o]) => ({ o, z: zIndex(o), at: pagePosition(o) }));
    for (const { o, z } of stacked) expect(z, o).not.toBeNull();
    const expected = [...stacked].sort((a, b) => b.z - a.z || b.at - a.at).map((s) => s.o);
    expect(stacked.map((s) => s.o)).toEqual(expected);
    // In plain terms: the reset dialog over everything, Settings under everything.
    expect(stacked[0].o).toBe('reset-confirm');
    expect(stacked.at(-1).o).toBe('settings-overlay');
  });

  it('picks the closing button of the topmost open panel, or none', () => {
    const open = (...ids) => (o) => ids.includes(o);
    expect(closerOnTop(open())).toBeNull();
    expect(closerOnTop(open('settings-overlay'))).toBe('menu-button');
    expect(closerOnTop(open('settings-overlay', 'effects-overlay'))).toBe('effects-close');
    expect(closerOnTop(open('settings-overlay', 'help-overlay'))).toBe('help-close');
    expect(closerOnTop(open('settings-overlay', 'goals-overlay', 'reset-confirm'))).toBe('reset-cancel');
    expect(closerOnTop(open('help-overlay'))).toBe('help-close'); // a first visit: How to Play alone
  });
});

describe('the keyboard gives Escape to a panel before replay', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** connectKeyboard on a stand-in window; returns a function that presses a key. */
  function keyboard(deps) {
    let handler;
    vi.stubGlobal('window', { addEventListener: (type, fn) => { if (type === 'keydown') handler = fn; } });
    connectKeyboard(deps);
    return (key) => handler({ key, target: { tagName: 'BODY' }, preventDefault() {} });
  }
  const replay = () => ({ active: true, exit: vi.fn(), toggle: vi.fn() });

  it('closes the open panel and stays in replay', () => {
    const r = replay();
    const closePanel = vi.fn(() => true);
    keyboard({ debug: { toggle() {} }, replay: r, closePanel })('Escape');
    expect(closePanel).toHaveBeenCalledOnce();
    expect(r.exit).not.toHaveBeenCalled();
  });

  it('leaves replay when no panel is open', () => {
    const r = replay();
    const closePanel = vi.fn(() => false);
    keyboard({ debug: { toggle() {} }, replay: r, closePanel })('Escape');
    expect(r.exit).toHaveBeenCalledOnce();
  });

  it('asks no panel to close for other keys', () => {
    const closePanel = vi.fn(() => true);
    const r = replay();
    keyboard({ debug: { toggle() {} }, replay: r, closePanel })('r');
    expect(closePanel).not.toHaveBeenCalled();
    expect(r.toggle).toHaveBeenCalledOnce();
  });
});

describe('the fade under a panel\'s list', () => {
  it('shows while the list can scroll further down, and not at its end', () => {
    expect(hasMoreBelow({ scrollTop: 0, clientHeight: 660, scrollHeight: 734 })).toBe(true); // Settings at 1440×900
    expect(hasMoreBelow({ scrollTop: 72, clientHeight: 660, scrollHeight: 734 })).toBe(true);
    expect(hasMoreBelow({ scrollTop: 74, clientHeight: 660, scrollHeight: 734 })).toBe(false);
    expect(hasMoreBelow({ scrollTop: 0, clientHeight: 734, scrollHeight: 734 })).toBe(false); // it all fits
  });

  it('counts a list a fraction of a pixel from its end as at the end', () => {
    expect(hasMoreBelow({ scrollTop: 73.5, clientHeight: 660, scrollHeight: 734 })).toBe(false);
    expect(hasMoreBelow({ scrollTop: 74 - SCROLL_FADE.slackPx - 0.5, clientHeight: 660, scrollHeight: 734 })).toBe(true);
  });

  it('covers every panel\'s scrolling list, and the CSS fades each one', () => {
    for (const id of SCROLL_FADE_IDS) {
      expect(pagePosition(id), id).toBeGreaterThan(0);
      expect(css, id).toMatch(new RegExp(`#${id}\\s*\\{[^}]*overflow-y:\\s*auto`));
    }
    const fade = css.match(/:is\(([^)]*)\)\.more-below/);
    expect(fade[1].split(',').map((s) => s.trim().slice(1)).sort()).toEqual([...SCROLL_FADE_IDS].sort());
    // And no other panel list scrolls without a fade.
    const scrolling = [...css.matchAll(/#([\w-]+)\s*\{[^}]*overflow-y:\s*auto/g)].map((m) => m[1]);
    expect(scrolling.sort()).toEqual([...SCROLL_FADE_IDS].sort());
  });
});
