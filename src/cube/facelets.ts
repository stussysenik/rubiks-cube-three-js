/**
 * Projection from group element to stickers.
 *
 * Everything here is derived from one function — `faceletAt` — which maps a
 * grid cell and an outward direction to an index in the 54-character sticker
 * string. The corner and edge sticker tables are computed from it at module
 * load rather than transcribed. A hand-typed sticker table is the standard
 * source of silent cube bugs: one wrong column still produces a plausible
 * string, and every downstream test passes until a specific turn is made.
 *
 * String layout is the conventional one: U, R, F, D, L, B, nine each, read
 * left-to-right top-to-bottom with U seen from above (B at its top edge) and D
 * seen from below (F at its top edge).
 */

import { CORNERS, EDGES, FACES, type Cube, type Face } from "./model";

/** Grid coordinate on one axis. The centre layer is 0. */
export type Axis = -1 | 0 | 1;

export type Cell = { readonly x: Axis; readonly y: Axis; readonly z: Axis };

const OFFSET = { U: 0, R: 9, F: 18, D: 27, L: 36, B: 45 } as const satisfies Record<Face, number>;

/**
 * Index of the sticker on `face` of the cubie at (x, y, z), or null when that
 * cubie has no sticker there (an interior direction).
 *
 * Each branch reads as "row from the top of that face's view, column from its
 * left" — which is why the expressions differ per face: each face is viewed
 * from outside, so its notion of left and up is a different pair of axes.
 */
export const faceletAt = (cell: Cell, face: Face): number | null => {
  const { x, y, z } = cell;
  switch (face) {
    case "U":
      return y === 1 ? OFFSET.U + (z + 1) * 3 + (x + 1) : null;
    case "D":
      return y === -1 ? OFFSET.D + (1 - z) * 3 + (x + 1) : null;
    case "F":
      return z === 1 ? OFFSET.F + (1 - y) * 3 + (x + 1) : null;
    case "B":
      return z === -1 ? OFFSET.B + (1 - y) * 3 + (1 - x) : null;
    case "R":
      return x === 1 ? OFFSET.R + (1 - y) * 3 + (1 - z) : null;
    case "L":
      return x === -1 ? OFFSET.L + (1 - y) * 3 + (z + 1) : null;
    default: {
      const unreachable: never = face;
      return unreachable;
    }
  }
};

/**
 * Home geometry of each cubie slot.
 *
 * The face list is the orientation convention, and it is load-bearing. For a
 * corner, the faces are listed clockwise seen from outside that corner, with
 * the U or D face first — so twist 0 means "the U/D sticker is on the U/D
 * face". For an edge, the U/D face is first where there is one, otherwise the
 * F/B face; flip 0 means that sticker is on that face.
 */
const CORNER_HOME = {
  URF: { cell: { x: 1, y: 1, z: 1 }, faces: ["U", "R", "F"] },
  UFL: { cell: { x: -1, y: 1, z: 1 }, faces: ["U", "F", "L"] },
  ULB: { cell: { x: -1, y: 1, z: -1 }, faces: ["U", "L", "B"] },
  UBR: { cell: { x: 1, y: 1, z: -1 }, faces: ["U", "B", "R"] },
  DFR: { cell: { x: 1, y: -1, z: 1 }, faces: ["D", "F", "R"] },
  DLF: { cell: { x: -1, y: -1, z: 1 }, faces: ["D", "L", "F"] },
  DBL: { cell: { x: -1, y: -1, z: -1 }, faces: ["D", "B", "L"] },
  DRB: { cell: { x: 1, y: -1, z: -1 }, faces: ["D", "R", "B"] },
} as const satisfies Record<string, { cell: Cell; faces: readonly Face[] }>;

const EDGE_HOME = {
  UR: { cell: { x: 1, y: 1, z: 0 }, faces: ["U", "R"] },
  UF: { cell: { x: 0, y: 1, z: 1 }, faces: ["U", "F"] },
  UL: { cell: { x: -1, y: 1, z: 0 }, faces: ["U", "L"] },
  UB: { cell: { x: 0, y: 1, z: -1 }, faces: ["U", "B"] },
  DR: { cell: { x: 1, y: -1, z: 0 }, faces: ["D", "R"] },
  DF: { cell: { x: 0, y: -1, z: 1 }, faces: ["D", "F"] },
  DL: { cell: { x: -1, y: -1, z: 0 }, faces: ["D", "L"] },
  DB: { cell: { x: 0, y: -1, z: -1 }, faces: ["D", "B"] },
  FR: { cell: { x: 1, y: 0, z: 1 }, faces: ["F", "R"] },
  FL: { cell: { x: -1, y: 0, z: 1 }, faces: ["F", "L"] },
  BL: { cell: { x: -1, y: 0, z: -1 }, faces: ["B", "L"] },
  BR: { cell: { x: 1, y: 0, z: -1 }, faces: ["B", "R"] },
} as const satisfies Record<string, { cell: Cell; faces: readonly Face[] }>;

const indicesOf = (home: { cell: Cell; faces: readonly Face[] }): number[] =>
  home.faces.map((face) => {
    const index = faceletAt(home.cell, face);
    if (index === null) throw new Error(`slot geometry disagrees with grid at ${face}`);
    return index;
  });

/** Sticker index per slot, in orientation order. Derived, never typed by hand. */
const CORNER_FACELET = CORNERS.map((name) => indicesOf(CORNER_HOME[name]));
const EDGE_FACELET = EDGES.map((name) => indicesOf(EDGE_HOME[name]));

/** Sticker colour per cubie, in the same order. A cubie's colours never change. */
const CORNER_COLOR = CORNERS.map((name) => CORNER_HOME[name].faces);
const EDGE_COLOR = EDGES.map((name) => EDGE_HOME[name].faces);

export const SOLVED_FACELETS = FACES.map((face) => face.repeat(9)).join("");

/**
 * Renders the sticker string.
 *
 * Slot i holds cubie cp[i] rotated by co[i], so cubie colour n lands on the
 * slot's sticker (n + twist) — the modular shift *is* the orientation.
 */
export const toFacelets = (cube: Cube): string => {
  const f = new Array<string>(54);

  for (let i = 0; i < 8; i++) {
    const colors = CORNER_COLOR[cube.cp[i]];
    const slot = CORNER_FACELET[i];
    const twist = cube.co[i];
    for (let n = 0; n < 3; n++) f[slot[(n + twist) % 3]] = colors[n];
  }

  for (let i = 0; i < 12; i++) {
    const colors = EDGE_COLOR[cube.ep[i]];
    const slot = EDGE_FACELET[i];
    const flip = cube.eo[i];
    for (let n = 0; n < 2; n++) f[slot[(n + flip) % 2]] = colors[n];
  }

  // Centres are fixed: a face is named by the centre that never moves.
  for (const face of FACES) f[OFFSET[face] + 4] = face;

  return f.join("");
};

export type Sticker = { readonly face: Face; readonly index: number };

export type Cubie = {
  readonly cell: Cell;
  readonly stickers: readonly Sticker[];
};

const AXES = [-1, 0, 1] as const;

/**
 * The 26 visible cubies with their sticker slots.
 *
 * The renderer builds geometry from this once and never rebuilds it. Cubies
 * stay at their home cells forever; only the colours read from the sticker
 * string change. Turning is therefore an animation over a static scene graph,
 * not a mutation of it — the server stays the only thing that knows the state.
 */
export const CUBIES: readonly Cubie[] = AXES.flatMap((x) =>
  AXES.flatMap((y) =>
    AXES.map((z) => ({ cell: { x, y, z }, stickers: stickersOf({ x, y, z }) })),
  ),
).filter((cubie) => cubie.stickers.length > 0);

function stickersOf(cell: Cell): Sticker[] {
  const out: Sticker[] = [];
  for (const face of FACES) {
    const index = faceletAt(cell, face);
    if (index !== null) out.push({ face, index });
  }
  return out;
}

/** Outward unit normal of each face, in scene coordinates. */
export const NORMAL = {
  U: [0, 1, 0],
  D: [0, -1, 0],
  R: [1, 0, 0],
  L: [-1, 0, 0],
  F: [0, 0, 1],
  B: [0, 0, -1],
} as const satisfies Record<Face, readonly [number, number, number]>;

/** True when the cubie sits in the layer that `face` turns. */
export const inLayer = (cell: Cell, face: Face): boolean => {
  const [nx, ny, nz] = NORMAL[face];
  return cell.x * nx + cell.y * ny + cell.z * nz === 1;
};
