/**
 * Derived properties of a cube state.
 *
 * Every value here is a pure function of the group element — nothing is
 * accumulated, nothing is remembered. That matters for the history log: an
 * event stores the state, and any property can be recomputed from it later,
 * including properties that did not exist when the event was written. A log of
 * pre-computed numbers would freeze today's questions into the record.
 *
 * The four coordinates at the bottom (twist, flip, and the two permutation
 * ranks) together *are* the state — two cubes with equal coordinates are the
 * same cube. They are what makes an integer address for a position possible.
 */

import { SOLVED, type Cube } from "./model";
import { SOLVED_FACELETS, toFacelets } from "./facelets";

export type Props = {
  /** Every cubie home and untwisted. */
  readonly solved: boolean;
  /** Reachable by turning a solid cube: the three invariants all hold. */
  readonly legal: boolean;

  readonly cornersPlaced: number;
  readonly cornersOriented: number;
  readonly edgesPlaced: number;
  readonly edgesOriented: number;
  /** Cubies both in the right slot and correctly oriented, of 20. */
  readonly cubiesHome: number;
  /** Stickers matching a solved cube, of 54. */
  readonly faceletsHome: number;
  /** Faces showing a single colour, of 6. */
  readonly facesSolved: number;

  /**
   * Total corner twist mod 3, and total edge flip mod 2. Both are conserved by
   * every legal turn, so both are 0 on any cube that was never disassembled.
   * A nonzero value means the state came from somewhere other than turning.
   */
  readonly twist: number;
  readonly flip: number;

  /**
   * Corner and edge permutation parity. Every quarter turn is a 4-cycle on
   * corners and a 4-cycle on edges, so it flips both — the two parities are
   * therefore always equal on a legal cube. Unequal parity is the signature of
   * a swapped pair.
   */
  readonly cornerParity: 0 | 1;
  readonly edgeParity: 0 | 1;
  readonly parityOk: boolean;

  /** Coordinates. Together these identify the state exactly. */
  readonly twistIndex: number;
  readonly flipIndex: number;
  readonly cornerPermIndex: number;
  readonly edgePermIndex: number;
};

/** Parity of a permutation: the number of inversions, mod 2. */
const parityOf = (p: readonly number[]): 0 | 1 => {
  let inversions = 0;
  for (let i = 0; i < p.length; i++) {
    for (let j = i + 1; j < p.length; j++) if (p[i] > p[j]) inversions++;
  }
  return (inversions % 2) as 0 | 1;
};

/**
 * Lehmer rank of a permutation, 0 .. n!-1.
 *
 * Digit i counts how many later entries are smaller than entry i; the digits
 * are then read in the factorial number system. This is a bijection, so the
 * rank is a lossless address for the permutation rather than a hash.
 */
const rankOf = (p: readonly number[]): number => {
  let rank = 0;
  for (let i = 0; i < p.length; i++) {
    let smaller = 0;
    for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) smaller++;
    rank = rank * (p.length - i) + smaller;
  }
  return rank;
};

/**
 * Base-k rank of an orientation vector, dropping the last entry.
 *
 * The last entry carries no information: the total is fixed mod k, so entry
 * n-1 is determined by the other n-1. Including it would double-count and
 * break the coordinate's bijection with reachable states.
 */
const orientationIndex = (o: readonly number[], k: number): number =>
  o.slice(0, -1).reduce((acc, v) => acc * k + v, 0);

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

export const props = (cube: Cube): Props => {
  const facelets = toFacelets(cube);

  let faceletsHome = 0;
  for (let i = 0; i < 54; i++) if (facelets[i] === SOLVED_FACELETS[i]) faceletsHome++;

  let facesSolved = 0;
  for (let f = 0; f < 6; f++) {
    const face = facelets.slice(f * 9, f * 9 + 9);
    if ([...face].every((c) => c === face[4])) facesSolved++;
  }

  const cornersPlaced = cube.cp.filter((c, i) => c === SOLVED.cp[i]).length;
  const edgesPlaced = cube.ep.filter((e, i) => e === SOLVED.ep[i]).length;
  const cornersOriented = cube.co.filter((o) => o === 0).length;
  const edgesOriented = cube.eo.filter((o) => o === 0).length;

  const cornersHome = cube.cp.filter((c, i) => c === SOLVED.cp[i] && cube.co[i] === 0).length;
  const edgesHome = cube.ep.filter((e, i) => e === SOLVED.ep[i] && cube.eo[i] === 0).length;

  const twist = sum(cube.co) % 3;
  const flip = sum(cube.eo) % 2;
  const cornerParity = parityOf(cube.cp);
  const edgeParity = parityOf(cube.ep);
  const parityOk = cornerParity === edgeParity;

  return {
    solved: faceletsHome === 54,
    legal: twist === 0 && flip === 0 && parityOk,

    cornersPlaced,
    cornersOriented,
    edgesPlaced,
    edgesOriented,
    cubiesHome: cornersHome + edgesHome,
    faceletsHome,
    facesSolved,

    twist,
    flip,
    cornerParity,
    edgeParity,
    parityOk,

    twistIndex: orientationIndex(cube.co, 3),
    flipIndex: orientationIndex(cube.eo, 2),
    cornerPermIndex: rankOf(cube.cp),
    edgePermIndex: rankOf(cube.ep),
  };
};
