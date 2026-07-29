/**
 * The shape of one history entry, and how a cube state is written down.
 *
 * An entry stores the *whole* state, not a diff. Diffs make a log cheap to
 * write and expensive to read: seeking to entry 40,000 means replaying 40,000
 * turns. A whole-state entry is 40 characters, so seeking is one indexed row
 * read at any depth. At cube scale the storage is irrelevant and the O(1) seek
 * is the entire feature.
 */

import { type Cube } from "@/cube";

export const KINDS = ["init", "turn", "scramble", "reset", "seek", "orient"] as const;
export type Kind = (typeof KINDS)[number];

/**
 * Whole-cube view rotation, as a quaternion. Orientation is a property too.
 *
 * Named fields rather than a 4-tuple: this value crosses a Durable Object RPC
 * boundary, and the RPC type wrapper widens tuples to plain arrays — so a tuple
 * here would need a cast at every call site to get its length back.
 */
export type View = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
};

/**
 * The three-quarter view: Euler XYZ (-0.42, -0.62, 0) as a quaternion.
 *
 * Identity points the camera straight down -Z, which shows one face square-on
 * and reads as a flat nine-square grid rather than a cube. This orientation
 * shows three faces, so depth is legible before anything is dragged. The scene
 * applies whatever the head entry recorded, so the home value is the one a cube
 * with no history is seen at.
 */
export const VIEW_HOME: View = { x: -0.198523, y: -0.298357, z: 0.063592, w: 0.931412 };

export type Ev = {
  /** Monotonic from 1, never reused, never reset. See `CubeLog`. */
  readonly seq: number;
  /** Epoch milliseconds, server clock. */
  readonly t: number;
  /** Milliseconds since the previous entry; 0 for the first. */
  readonly dt: number;
  readonly kind: Kind;
  /** Human-readable cause: "R'", "seed 42 x 25", "seq 137". */
  readonly note: string;
  readonly cube: Cube;
  readonly view: View;
  /** Which client caused it. Distinct tabs on one log are distinct actors. */
  readonly by: string;
};

/**
 * A permutation or orientation vector as base-36 digits, one character each.
 *
 * Every value in every vector is under 12, so one character always suffices and
 * the encoding is fixed-width: cp and co are 8 characters, ep and eo are 12.
 * Fixed width is what lets a row be validated by length alone.
 */
const encodeVec = (v: readonly number[]): string => v.map((n) => n.toString(36)).join("");

const decodeVec = (s: string): number[] => [...s].map((c) => parseInt(c, 36));

export const encodeCube = (cube: Cube): string =>
  [encodeVec(cube.cp), encodeVec(cube.co), encodeVec(cube.ep), encodeVec(cube.eo)].join("");

export const decodeCube = (s: string): Cube => ({
  cp: decodeVec(s.slice(0, 8)),
  co: decodeVec(s.slice(8, 16)),
  ep: decodeVec(s.slice(16, 28)),
  eo: decodeVec(s.slice(28, 40)),
});

export const encodeView = (view: View): string =>
  [view.x, view.y, view.z, view.w].join(",");

export const decodeView = (s: string): View => {
  const [x = 0, y = 0, z = 0, w = 1] = s.split(",").map(Number);
  return { x, y, z, w };
};

/** What a caller submits. The log assigns `seq`, `t` and `dt` itself. */
export type EvInput = {
  readonly kind: Kind;
  readonly note: string;
  readonly cube: Cube;
  readonly view: View;
  readonly by: string;
};

/** A page of history, newest first, with the cursor for the next page. */
export type Page = {
  readonly rows: readonly Ev[];
  /** Pass as `before` to fetch the next older page; null when the log is exhausted. */
  readonly next: number | null;
  /** Entries in the whole log. Unbounded by construction. */
  readonly total: number;
};
