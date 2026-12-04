/**
 * Color vision deficiency simulation for the palette tests (2.11): Machado, Oliveira and
 * Fernandes (2009), full severity, applied in linear RGB; colors compared in CIELAB (ΔE 1976).
 */

/** Machado 2009's matrices at severity 1, rows of 3 (linear RGB in, linear RGB out). */
export const VISION = {
  typical: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.011820, 0.042940, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.303900],
};

const linear = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

/** CIELAB (D65) of a linear RGB triple. */
function lab([r, g, b]) {
  const X = 0.4124 * r + 0.3576 * g + 0.1805 * b, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = 0.0193 * r + 0.1192 * g + 0.9505 * b;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(X / 0.95047), fy = f(Y), fz = f(Z / 1.08883);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** How a 0xRRGGBB color looks with `vision`, in CIELAB. @param {number} hex @param {number[]} vision */
export function seen(hex, vision = VISION.typical) {
  const rgb = [hex >> 16, (hex >> 8) & 255, hex & 255].map(linear);
  const m = vision;
  return lab([0, 1, 2].map(i => Math.min(1, Math.max(0, m[i * 3] * rgb[0] + m[i * 3 + 1] * rgb[1] + m[i * 3 + 2] * rgb[2]))));
}

/** ΔE 1976 between two CIELAB colors. */
export const deltaE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * The closest pair among `keys` of a palette, as seen with `vision`.
 * @param {Record<string, number>} colors @param {string[]} keys @param {number[]} vision
 * @returns {{ distance: number, pair: string[] }}
 */
export function closestPair(colors, keys, vision) {
  let best = { distance: Infinity, pair: [] };
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const distance = deltaE(seen(colors[keys[i]], vision), seen(colors[keys[j]], vision));
      if (distance < best.distance) best = { distance, pair: [keys[i], keys[j]] };
    }
  }
  return best;
}
