/**
 * A deterministic stand-in for setTimeout, for code that takes a `schedule(fn, ms)`
 * (game/turn.js) or reads setTimeout as a free variable (the original's functions).
 * Timers fire in time order, ties in scheduling order, as browsers do.
 */
export function manualClock() {
  let now = 0, seq = 0;
  /** @type {{ at: number, seq: number, fn: () => void }[]} */
  const queue = [];
  return {
    get now() { return now; },
    get pending() { return queue.length; },
    /** @param {() => void} fn @param {number} [ms] */
    schedule(fn, ms = 0) { queue.push({ at: now + Math.max(0, ms || 0), seq: seq++, fn }); },
    /** Fire the next timer. @returns {boolean} false if none was pending */
    step() {
      if (!queue.length) return false;
      queue.sort((a, b) => a.at - b.at || a.seq - b.seq);
      const t = queue.shift();
      now = t.at;
      t.fn();
      return true;
    },
    /** Fire timers until none are left (or a runaway limit is hit). */
    runAll(limit = 100_000) {
      for (let n = 0; queue.length; n++) {
        if (n >= limit) throw new Error('manualClock: timers never settle');
        queue.sort((a, b) => a.at - b.at || a.seq - b.seq);
        const t = queue.shift();
        now = t.at;
        t.fn();
      }
    },
  };
}
