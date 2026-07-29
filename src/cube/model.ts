/**
 * Cube state as a group element.
 *
 * A 3x3x3 cube is not 54 coloured squares; it is 20 movable cubies whose
 * positions and orientations form a group under composition. Stickers are a
 * projection of that group element (see `facelets.ts`), never the source.
 * Storing the group element is what makes twist, flip and parity computable at
 * all — they are invisible in a sticker string.
 *
 * The representation is Kociemba's: four arrays, indexed *by slot*, holding
 * *which cubie sits there* and *how far it is rotated*.
 *
 *   cp[i] = index of the corner cubie occupying corner slot i
 *   co[i] = that corner's twist, 0..2, clockwise about the slot's outward axis
 *   ep[i] = index of the edge cubie occupying edge slot i
 *   eo[i] = that edge's flip, 0..1
 *
 * Slot order is fixed and load-bearing; every table below is written against it.
 */

/** Corner slots, in table order. U/D first letter, then clockwise. */
export const CORNERS = ["URF", "UFL", "ULB", "UBR", "DFR", "DLF", "DBL", "DRB"] as const;

/** Edge slots, in table order. */
export const EDGES = ["UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"] as const;

export type Corner = (typeof CORNERS)[number];
export type Edge = (typeof EDGES)[number];

/** The six faces. Notation letters double as the identifier — no enum, no map. */
export const FACES = ["U", "R", "F", "D", "L", "B"] as const;
export type Face = (typeof FACES)[number];

/** Quarter turns clockwise, viewed from outside the face. 4 would be identity. */
export const TURNS = [1, 2, 3] as const;
export type Turn = (typeof TURNS)[number];

export type Move = { readonly face: Face; readonly turns: Turn };

/**
 * The four arrays travel together and are always mutated as a unit, so they are
 * one readonly value. Every transform returns a new Cube; nothing is edited in
 * place. That immutability is what lets the history log keep a full snapshot per
 * event without defensive copying.
 */
export type Cube = {
  readonly cp: readonly number[];
  readonly co: readonly number[];
  readonly ep: readonly number[];
  readonly eo: readonly number[];
};

export const SOLVED: Cube = {
  cp: [0, 1, 2, 3, 4, 5, 6, 7],
  co: [0, 0, 0, 0, 0, 0, 0, 0],
  ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};

/**
 * Quarter-turn generators.
 *
 * Each is itself a Cube: the state reached by applying that turn to a solved
 * cube. That is the whole trick — a move and a position are the same kind of
 * thing, so applying a move is just group composition and no separate "move
 * engine" is needed.
 *
 * The twist values in `co` encode how a corner's sticker set rotates when it
 * changes which axis it sits on. U and D turns keep every corner on the same
 * U/D axis, so their `co` is all zeros; R, L, F and B do not, so theirs is not.
 * Likewise `eo` is nonzero only for F and B, the turns that move edges between
 * the orientation-defining slice sets.
 */
const GEN = {
  U: {
    cp: [3, 0, 1, 2, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  R: {
    cp: [4, 1, 2, 0, 7, 5, 6, 3],
    co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  F: {
    cp: [1, 5, 2, 3, 0, 4, 6, 7],
    co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11],
    eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  },
  D: {
    cp: [0, 1, 2, 3, 5, 6, 7, 4],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  L: {
    cp: [0, 2, 6, 3, 4, 1, 5, 7],
    co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  B: {
    cp: [0, 1, 3, 7, 4, 5, 2, 6],
    co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7],
    eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
  },
} as const satisfies Record<Face, Cube>;

/**
 * Group composition: the state reached by doing `a`, then `b`.
 *
 * Permutations compose by lookup — slot i of the result holds whatever `a` had
 * in the slot `b` moved into it. Orientations compose by *addition* in their
 * modulus, because a twist applied to an already-twisted cubie accumulates.
 * Getting that addition wrong is the classic cube bug: the permutation looks
 * right and the colours are subtly impossible.
 */
export const compose = (a: Cube, b: Cube): Cube => {
  const cp: number[] = new Array(8);
  const co: number[] = new Array(8);
  for (let i = 0; i < 8; i++) {
    const from = b.cp[i];
    cp[i] = a.cp[from];
    co[i] = (a.co[from] + b.co[i]) % 3;
  }

  const ep: number[] = new Array(12);
  const eo: number[] = new Array(12);
  for (let i = 0; i < 12; i++) {
    const from = b.ep[i];
    ep[i] = a.ep[from];
    eo[i] = (a.eo[from] + b.eo[i]) % 2;
  }

  return { cp, co, ep, eo };
};

/** Applies one move. `turns` is repeated composition of the quarter-turn generator. */
export const apply = (cube: Cube, move: Move): Cube => {
  const gen = GEN[move.face];
  let next = cube;
  for (let n = 0; n < move.turns; n++) next = compose(next, gen);
  return next;
};

export const applyAll = (cube: Cube, moves: readonly Move[]): Cube =>
  moves.reduce(apply, cube);

/** The move that undoes `move`. A half turn is its own inverse. */
export const invert = (move: Move): Move => ({
  face: move.face,
  turns: (4 - move.turns) as Turn,
});

const SUFFIX = { 1: "", 2: "2", 3: "'" } as const satisfies Record<Turn, string>;

export const format = (move: Move): string => `${move.face}${SUFFIX[move.turns]}`;

export const formatAll = (moves: readonly Move[]): string => moves.map(format).join(" ");

const isFace = (value: string): value is Face => (FACES as readonly string[]).includes(value);

/**
 * Parses standard notation. Returns null rather than throwing: input reaches
 * this from a text field and from the URL, where a bad token is a value to
 * reject, not an exception to unwind.
 */
export const parse = (token: string): Move | null => {
  const face = token[0];
  if (face === undefined || !isFace(face)) return null;

  const rest = token.slice(1);
  if (rest === "") return { face, turns: 1 };
  if (rest === "2") return { face, turns: 2 };
  if (rest === "'" || rest === "’") return { face, turns: 3 };
  return null;
};

export const parseAll = (text: string): Move[] | null => {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  const moves: Move[] = [];
  for (const token of tokens) {
    const move = parse(token);
    if (move === null) return null;
    moves.push(move);
  }
  return moves;
};

export const equals = (a: Cube, b: Cube): boolean =>
  a.cp.every((v, i) => v === b.cp[i]) &&
  a.co.every((v, i) => v === b.co[i]) &&
  a.ep.every((v, i) => v === b.ep[i]) &&
  a.eo.every((v, i) => v === b.eo[i]);

export const isSolved = (cube: Cube): boolean => equals(cube, SOLVED);
