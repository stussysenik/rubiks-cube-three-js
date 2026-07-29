/**
 * The log suite. Runs in workerd against a real SQLite-backed Durable Object.
 *
 * Each test proves one of the properties the interface depends on. The word
 * "infinity" in this project is not decoration: it means the log is never
 * truncated, never compacted, never renumbered, and never gets slower to reach
 * into. Those are the four things checked here.
 */

// `env` comes from `cloudflare:workers`, not `cloudflare:test`: inside the pool
// the test file runs in the same isolate as the Worker, so it reads the same
// bindings the generated `worker-configuration.d.ts` already types.
import { env } from "cloudflare:workers";
import { describe, expect, test } from "vitest";
import { SOLVED, apply, applyAll, scramble, toFacelets } from "@/cube";
import { VIEW_HOME, type EvInput } from "./types";

const log = (name: string) => env.CUBE_LOG.get(env.CUBE_LOG.idFromName(name));

const entry = (over: Partial<EvInput> = {}): EvInput => ({
  kind: "turn",
  note: "R",
  cube: SOLVED,
  view: VIEW_HOME,
  by: "test",
  ...over,
});

describe("append", () => {
  test("sequence numbers start at 1 and never skip", async () => {
    const it = log("seq");
    for (let n = 1; n <= 25; n++) {
      const ev = await it.push(entry({ note: `m${n}` }));
      expect(ev.seq).toBe(n);
    }
    expect(await it.count()).toBe(25);
  });

  test("the head is the newest entry", async () => {
    const it = log("head");
    expect(await it.head()).toBe(null);

    await it.push(entry({ note: "first" }));
    const last = await it.push(entry({ note: "second" }));

    const head = await it.head();
    expect(head?.seq).toBe(last.seq);
    expect(head?.note).toBe("second");
  });

  test("an empty log reports a solved cube without writing", async () => {
    const it = log("empty");
    const current = await it.current();

    expect(current.seq).toBe(0);
    expect(toFacelets(current.cube)).toBe(toFacelets(SOLVED));
    // Reading must not create an entry.
    expect(await it.count()).toBe(0);
  });

  test("state survives the round trip exactly", async () => {
    const it = log("roundtrip");
    const scrambled = applyAll(SOLVED, scramble(99, 25));

    const written = await it.push(entry({ cube: scrambled }));
    const read = await it.at(written.seq);

    expect(read?.cube.cp).toEqual(scrambled.cp);
    expect(read?.cube.co).toEqual(scrambled.co);
    expect(read?.cube.ep).toEqual(scrambled.ep);
    expect(read?.cube.eo).toEqual(scrambled.eo);
    expect(toFacelets(read!.cube)).toBe(toFacelets(scrambled));
  });

  test("the view quaternion survives the round trip", async () => {
    const it = log("view");
    const view = { x: 0.1234, y: -0.5678, z: 0.9012, w: 0.3456 };
    const written = await it.push(entry({ kind: "orient", view }));
    expect((await it.at(written.seq))?.view).toEqual(view);
  });
});

describe("append-only", () => {
  test("a reset adds an entry instead of clearing the log", async () => {
    const it = log("reset");
    const scrambled = applyAll(SOLVED, scramble(3, 25));
    const first = await it.push(entry({ kind: "scramble", cube: scrambled }));

    await it.push(entry({ kind: "reset", note: "solved", cube: SOLVED }));

    // The pre-reset state is still addressable, and numbering did not restart.
    expect(await it.count()).toBe(2);
    const recovered = await it.at(first.seq);
    expect(toFacelets(recovered!.cube)).toBe(toFacelets(scrambled));
    expect((await it.head())?.seq).toBe(2);
  });

  test("a seek appends rather than rewinding", async () => {
    const it = log("seek");
    await it.push(entry({ note: "a", cube: apply(SOLVED, { face: "R", turns: 1 }) }));
    await it.push(entry({ note: "b", cube: apply(SOLVED, { face: "U", turns: 1 }) }));

    const target = await it.at(1);
    await it.push(entry({ kind: "seek", note: "seq 1", cube: target!.cube }));

    expect(await it.count()).toBe(3);
    expect((await it.head())?.seq).toBe(3);
    // Undoing left the undone entry in place.
    expect((await it.at(2))?.note).toBe("b");
  });

  test("elapsed time is recorded between entries", async () => {
    const it = log("dt");
    const first = await it.push(entry());
    expect(first.dt).toBe(0);

    await new Promise((r) => setTimeout(r, 12));
    const second = await it.push(entry());
    expect(second.dt).toBeGreaterThan(0);
  });
});

describe("paging", () => {
  const fill = async (name: string, n: number) => {
    const it = log(name);
    let cube = SOLVED;
    for (let i = 0; i < n; i++) {
      cube = apply(cube, { face: "R", turns: 1 });
      await it.push(entry({ note: `R#${i}`, cube }));
    }
    return it;
  };

  test("a page is newest first and carries a cursor", async () => {
    const it = await fill("page", 120);
    const first = await it.page();

    expect(first.total).toBe(120);
    expect(first.rows).toHaveLength(50);
    expect(first.rows[0].seq).toBe(120);
    expect(first.rows[49].seq).toBe(71);
    expect(first.next).toBe(70);
  });

  test("walking the cursor visits every entry exactly once", async () => {
    const it = await fill("walk", 120);

    const seen: number[] = [];
    let cursor: number | undefined = undefined;
    for (let guard = 0; guard < 20; guard++) {
      const page = await it.page(cursor);
      seen.push(...page.rows.map((r) => r.seq));
      if (page.next === null) break;
      cursor = page.next;
    }

    expect(seen).toHaveLength(120);
    expect(new Set(seen).size).toBe(120);
    // Descending, gapless, ending at the origin.
    expect(seen[0]).toBe(120);
    expect(seen[119]).toBe(1);
  });

  test("the page size is clamped", async () => {
    const it = await fill("clamp", 60);
    expect((await it.page(undefined, 5000)).rows.length).toBeLessThanOrEqual(200);
    expect((await it.page(undefined, 0)).rows).toHaveLength(1);
  });
});

describe("depth", () => {
  test("the oldest entry stays reachable and correct after 500 more", async () => {
    const it = log("depth");
    const origin = applyAll(SOLVED, scramble(7, 25));
    const first = await it.push(entry({ kind: "scramble", cube: origin }));

    let cube = origin;
    for (let i = 0; i < 500; i++) {
      cube = apply(cube, { face: "U", turns: 1 });
      await it.push(entry({ note: `U#${i}`, cube }));
    }

    expect(await it.count()).toBe(501);

    // Seeking to entry 1 of 501 reads one row: the entry holds a whole state,
    // so nothing is replayed to reconstruct it.
    const recovered = await it.at(first.seq);
    expect(toFacelets(recovered!.cube)).toBe(toFacelets(origin));
  });
});

describe("ledger", () => {
  test("aggregates cover every entry, not the loaded page", async () => {
    const it = log("stats");
    await it.push(entry({ kind: "scramble", by: "a" }));
    await it.push(entry({ kind: "turn", by: "a" }));
    await it.push(entry({ kind: "turn", by: "b" }));
    await it.push(entry({ kind: "reset", by: "b", cube: SOLVED }));
    await it.push(entry({ kind: "seek", by: "b" }));

    const stats = await it.stats();
    expect(stats.total).toBe(5);
    expect(stats.turns).toBe(2);
    expect(stats.scrambles).toBe(1);
    expect(stats.resets).toBe(1);
    expect(stats.seeks).toBe(1);
    expect(stats.actors).toBe(2);
    expect(stats.from).not.toBe(null);
  });

  test("solved states are counted by state, not by kind", async () => {
    const it = log("solves");
    await it.push(entry({ kind: "scramble", cube: applyAll(SOLVED, scramble(5, 25)) }));
    await it.push(entry({ kind: "turn", cube: SOLVED }));
    await it.push(entry({ kind: "reset", cube: SOLVED }));

    expect((await it.stats()).solves).toBe(2);
  });
});

describe("identity", () => {
  test("two names are two logs", async () => {
    await log("alpha").push(entry({ note: "only-in-alpha" }));

    expect(await log("alpha").count()).toBe(1);
    expect(await log("beta").count()).toBe(0);
  });

  test("one name is one log, however often it is resolved", async () => {
    await log("same").push(entry());
    await log("same").push(entry());
    expect(await log("same").count()).toBe(2);
  });
});
