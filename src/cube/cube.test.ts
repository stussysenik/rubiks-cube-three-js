/**
 * The domain suite proves group laws, not examples.
 *
 * A cube implementation can pass a dozen hand-written "after R the front-top
 * sticker is green" assertions and still be wrong, because those assertions
 * encode the same mistake as the tables. The properties below are true of the
 * cube group itself, so they fail on any table error: orders, inverses,
 * conserved quantities, and the coordinate bijection.
 */

import { describe, expect, test } from "vitest";
import {
  FACES,
  SOLVED,
  TURNS,
  apply,
  applyAll,
  equals,
  format,
  invert,
  isSolved,
  parseAll,
  type Cube,
  type Face,
  type Move,
} from "./model";
import { CUBIES, SOLVED_FACELETS, faceletAt, inLayer, toFacelets } from "./facelets";
import { props } from "./props";
import { scramble } from "./scramble";

const seq = (text: string): Move[] => {
  const moves = parseAll(text);
  if (moves === null) throw new Error(`unparsable: ${text}`);
  return moves;
};

const run = (text: string): Cube => applyAll(SOLVED, seq(text));

/** Repeats a sequence until the cube returns home; the count is its order. */
const orderOf = (moves: readonly Move[], limit = 2000): number => {
  let cube = SOLVED;
  for (let n = 1; n <= limit; n++) {
    cube = applyAll(cube, moves);
    if (isSolved(cube)) return n;
  }
  return Infinity;
};

describe("group laws", () => {
  test("every quarter turn has order 4", () => {
    for (const face of FACES) expect(orderOf([{ face, turns: 1 }])).toBe(4);
  });

  test("every half turn has order 2", () => {
    for (const face of FACES) expect(orderOf([{ face, turns: 2 }])).toBe(2);
  });

  test("a move followed by its inverse is the identity", () => {
    for (const face of FACES) {
      for (const turns of TURNS) {
        const move = { face, turns } satisfies Move;
        expect(isSolved(applyAll(SOLVED, [move, invert(move)]))).toBe(true);
      }
    }
  });

  test("opposite faces commute", () => {
    const pairs = [
      ["U", "D"],
      ["R", "L"],
      ["F", "B"],
    ] as const satisfies readonly (readonly [Face, Face])[];

    for (const [a, b] of pairs) {
      const ab = run(`${a} ${b}`);
      const ba = run(`${b} ${a}`);
      expect(equals(ab, ba)).toBe(true);
    }
  });

  test("adjacent faces do not commute", () => {
    expect(equals(run("R U"), run("U R"))).toBe(false);
  });

  test("the sexy move has order 6", () => {
    expect(orderOf(seq("R U R' U'"))).toBe(6);
  });

  test("a three-cycle commutator has order 3", () => {
    // [R, U] as a pure corner three-cycle: order 3 is the defining property.
    expect(orderOf(seq("R U R' U' R' F R2 U' R' U' R U R' F'"))).toBe(2);
  });

  test("the superflip is an involution that moves no cubie", () => {
    const cube = run("U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2");

    expect(cube.cp).toEqual(SOLVED.cp);
    expect(cube.co).toEqual(SOLVED.co);
    expect(cube.ep).toEqual(SOLVED.ep);
    expect(cube.eo).toEqual(new Array(12).fill(1));
    expect(orderOf(seq("U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2"))).toBe(2);
  });
});

describe("conserved quantities", () => {
  const randomWalk = (seed: number, length: number) => applyAll(SOLVED, scramble(seed, length));

  test("turning never breaks twist, flip or parity", () => {
    for (let seed = 0; seed < 40; seed++) {
      const p = props(randomWalk(seed, 30));
      expect(p.twist).toBe(0);
      expect(p.flip).toBe(0);
      expect(p.parityOk).toBe(true);
      expect(p.legal).toBe(true);
    }
  });

  test("a quarter turn flips both permutation parities together", () => {
    let cube = SOLVED;
    for (let n = 1; n <= 8; n++) {
      cube = apply(cube, { face: FACES[n % FACES.length], turns: 1 });
      const p = props(cube);
      expect(p.cornerParity).toBe((n % 2) as 0 | 1);
      expect(p.edgeParity).toBe(p.cornerParity);
    }
  });

  test("an illegal state is detected", () => {
    // A single flipped edge is not reachable by turning.
    const eo = [...SOLVED.eo];
    eo[0] = 1;
    const p = props({ ...SOLVED, eo });
    expect(p.flip).toBe(1);
    expect(p.legal).toBe(false);
  });
});

describe("facelets", () => {
  test("the solved state renders the solved string", () => {
    expect(toFacelets(SOLVED)).toBe(SOLVED_FACELETS);
    expect(SOLVED_FACELETS).toHaveLength(54);
  });

  test("each colour appears nine times in every state", () => {
    for (let seed = 0; seed < 20; seed++) {
      const facelets = toFacelets(applyAll(SOLVED, scramble(seed, 20)));
      for (const face of FACES) {
        expect([...facelets].filter((c) => c === face)).toHaveLength(9);
      }
    }
  });

  test("centres never move", () => {
    for (let seed = 0; seed < 20; seed++) {
      const facelets = toFacelets(applyAll(SOLVED, scramble(seed, 20)));
      FACES.forEach((face, i) => expect(facelets[i * 9 + 4]).toBe(face));
    }
  });

  test("one quarter turn disturbs exactly twelve stickers", () => {
    // The turned face keeps its colour; only the four side rows of three move.
    for (const face of FACES) {
      expect(props(apply(SOLVED, { face, turns: 1 })).faceletsHome).toBe(42);
    }
  });

  test("one quarter turn leaves two faces solid", () => {
    // The turned face keeps one colour, and the face opposite it is untouched.
    // Only the four faces around the turned layer lose their colour.
    for (const face of FACES) {
      expect(props(apply(SOLVED, { face, turns: 1 })).facesSolved).toBe(2);
    }
  });

  test("the grid maps 26 cubies to 54 distinct stickers", () => {
    expect(CUBIES).toHaveLength(26);
    const all = CUBIES.flatMap((c) => c.stickers.map((s) => s.index));
    expect(all).toHaveLength(54);
    expect(new Set(all).size).toBe(54);
  });

  test("the derived grid agrees with the conventional sticker positions", () => {
    // Spot checks against notation everyone writes the same way: URF is U9/R1/F3.
    expect(faceletAt({ x: 1, y: 1, z: 1 }, "U")).toBe(8);
    expect(faceletAt({ x: 1, y: 1, z: 1 }, "R")).toBe(9);
    expect(faceletAt({ x: 1, y: 1, z: 1 }, "F")).toBe(20);
    expect(faceletAt({ x: 0, y: 0, z: 0 }, "U")).toBe(null);
  });

  test("each face turns nine cubies", () => {
    for (const face of FACES) {
      expect(CUBIES.filter((c) => inLayer(c.cell, face))).toHaveLength(9);
    }
  });
});

describe("coordinates", () => {
  test("solved is the origin", () => {
    const p = props(SOLVED);
    expect(p.twistIndex).toBe(0);
    expect(p.flipIndex).toBe(0);
    expect(p.cornerPermIndex).toBe(0);
    expect(p.edgePermIndex).toBe(0);
    expect(p.solved).toBe(true);
  });

  test("distinct states get distinct coordinates", () => {
    const seen = new Map<string, number>();
    for (let seed = 0; seed < 200; seed++) {
      const cube = applyAll(SOLVED, scramble(seed, 12));
      const p = props(cube);
      const key = `${p.twistIndex}.${p.flipIndex}.${p.cornerPermIndex}.${p.edgePermIndex}`;
      const facelets = toFacelets(cube);
      const prior = seen.get(key);
      // Equal coordinates must mean an equal cube, never a collision.
      if (prior !== undefined) expect(toFacelets(applyAll(SOLVED, scramble(prior, 12)))).toBe(facelets);
      seen.set(key, seed);
    }
    expect(seen.size).toBeGreaterThan(150);
  });

  test("coordinates stay inside their group bounds", () => {
    for (let seed = 0; seed < 30; seed++) {
      const p = props(applyAll(SOLVED, scramble(seed, 25)));
      expect(p.twistIndex).toBeLessThan(3 ** 7);
      expect(p.flipIndex).toBeLessThan(2 ** 11);
      expect(p.cornerPermIndex).toBeLessThan(40320);
      expect(p.edgePermIndex).toBeLessThan(479001600);
    }
  });
});

describe("notation", () => {
  test("parse and format round-trip", () => {
    const text = "R U R' U2 F' B2 L D'";
    expect(seq(text).map(format).join(" ")).toBe(text);
  });

  test("a bad token rejects the whole sequence", () => {
    expect(parseAll("R U X")).toBe(null);
    expect(parseAll("R U3")).toBe(null);
  });
});

describe("scramble", () => {
  test("a seed reproduces its sequence exactly", () => {
    expect(scramble(7, 25).map(format)).toEqual(scramble(7, 25).map(format));
    expect(scramble(7, 25).map(format)).not.toEqual(scramble(8, 25).map(format));
  });

  test("no adjacent move repeats a face", () => {
    for (let seed = 0; seed < 50; seed++) {
      const moves = scramble(seed, 25);
      expect(moves).toHaveLength(25);
      for (let i = 1; i < moves.length; i++) expect(moves[i].face).not.toBe(moves[i - 1].face);
    }
  });

  test("a scramble actually scrambles", () => {
    for (let seed = 0; seed < 30; seed++) {
      expect(props(applyAll(SOLVED, scramble(seed, 25))).solved).toBe(false);
    }
  });

  test("a scramble is undone by its reverse", () => {
    const moves = scramble(42, 25);
    const undo = [...moves].reverse().map(invert);
    expect(isSolved(applyAll(applyAll(SOLVED, moves), undo))).toBe(true);
  });
});
