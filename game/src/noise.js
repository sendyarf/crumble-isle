// Deterministic randomness: a small integer generator plus smooth value noise, so a seed always
// grows the same island and the screenshot scenes never drift between runs.

/** A xorshift32 generator: `next()` returns a float in [0, 1), `int(n)` an integer below n. */
export function makeRng(seed) {
  let state = (seed | 0) || 0x9e3779b9;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state |= 0;
    return ((state >>> 0) % 100000) / 100000;
  };
  const api = {
    next,
    range: (lo, hi) => lo + next() * (hi - lo),
    int: (n) => Math.floor(next() * n) % Math.max(1, n),
    pick: (list) => list[Math.floor(next() * list.length) % list.length],
    chance: (p) => next() < p,
  };
  return api;
}

/** A hash of three integers to [0, 1), stable across runs and machines. */
export function hash3(x, y, z) {
  let h = x * 374761393 + y * 668265263 + z * 2147483647;
  h = (h ^ (h >>> 13)) * 1274126177;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

/** Smooth value noise on a 2-D grid of `scale` blocks per cell, in [-1, 1]. */
export function noise2(x, z, scale, salt = 0) {
  const fx = x / scale;
  const fz = z / scale;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = smooth(fx - x0);
  const tz = smooth(fz - z0);
  const v00 = hash3(x0, salt, z0);
  const v10 = hash3(x0 + 1, salt, z0);
  const v01 = hash3(x0, salt, z0 + 1);
  const v11 = hash3(x0 + 1, salt, z0 + 1);
  return lerp(lerp(v00, v10, tx), lerp(v01, v11, tx), tz) * 2 - 1;
}

/** Fractal value noise: `octaves` layers of noise2, in roughly [-1, 1]. */
export function fbm2(x, z, scale, octaves = 3, salt = 0) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let s = scale;
  for (let i = 0; i < octaves; i += 1) {
    sum += noise2(x, z, s, salt + i * 17) * amp;
    norm += amp;
    amp *= 0.5;
    s *= 0.5;
  }
  return sum / norm;
}

/** Noise sampled once around a circle, for an organic island outline: angle in radians. */
export function ringNoise(angle, radiusScale, salt = 0) {
  return fbm2(Math.cos(angle) * radiusScale * 10 + 40, Math.sin(angle) * radiusScale * 10 + 40, 10, 3, salt);
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
