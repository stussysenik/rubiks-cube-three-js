/**
 * Deterministic scrambles.
 *
 * The generator is seeded and pure, so a scramble is fully described by its
 * seed and length. The history log stores those two numbers instead of the
 * move list, and any client can regenerate the identical sequence. A
 * `Math.random` scramble would force the log to store the expansion and would
 * make a replay unverifiable.
 */

import { FACES, type Face, type Move, type Turn } from "./model";

/**
 * mulberry32: 32-bit state, one multiply-xor-shift round per draw.
 *
 * Chosen because it is short enough to read and its state is a single uint32,
 * which fits an integer seed column in the log with no encoding.
 */
const rng = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Opposite faces commute, so U D U is the same position as U2 D — and reads worse. */
const OPPOSITE = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" } as const satisfies Record<Face, Face>;

/**
 * A random move sequence with no redundant adjacent pairs.
 *
 * Two constraints: never repeat the previous face (R R2 is just R'), and never
 * sandwich a face between two turns of its opposite (R L R is R2 L). Without
 * them a nominally 25-move scramble routinely collapses to far fewer, and the
 * difficulty of a scramble stops matching its length.
 */
export const scramble = (seed: number, length = 25): Move[] => {
  const next = rng(seed);
  const moves: Move[] = [];
  let prev: Face | null = null;
  let beforePrev: Face | null = null;

  while (moves.length < length) {
    const face = FACES[Math.floor(next() * FACES.length)];
    if (face === prev) continue;
    if (prev !== null && face === beforePrev && prev === OPPOSITE[face]) continue;

    moves.push({ face, turns: (1 + Math.floor(next() * 3)) as Turn });
    beforePrev = prev;
    prev = face;
  }

  return moves;
};
