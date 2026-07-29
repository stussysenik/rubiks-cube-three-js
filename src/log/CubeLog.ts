/**
 * CubeLog — the append-only history, one Durable Object per cube.
 *
 * Why a Durable Object rather than a table in a shared database: this log needs
 * a single writer. Sequence numbers must be gapless and strictly increasing,
 * and "read the head, then append after it" must not interleave with another
 * request doing the same. A Durable Object is one object, in one place,
 * handling one request at a time — so that ordering is a property of the
 * runtime rather than something enforced with transactions and retries. Its
 * embedded SQLite lives on the same disk as the object, so a query here is a
 * local read, not a network round trip.
 *
 * The log is append-only in the strong sense: nothing is ever updated, deleted,
 * compacted or capped. `reset` appends a reset entry; it does not clear the
 * table, and `seq` does not restart. Undo appends. Seeking appends. The state
 * of the cube at any moment in its life is therefore still addressable at any
 * later moment, which is what makes the history infinite rather than merely
 * long.
 */

import { DurableObject } from "cloudflare:workers";
import { SOLVED } from "@/cube";
import {
  VIEW_HOME,
  decodeCube,
  decodeView,
  encodeCube,
  encodeView,
  type Ev,
  type EvInput,
  type Kind,
  type Page,
} from "./types";

type Row = {
  seq: number;
  t: number;
  dt: number;
  kind: string;
  note: string;
  cube: string;
  view: string;
  by: string;
};

/** Aggregates over the entire log, not over a page. */
export type Stats = {
  readonly total: number;
  readonly turns: number;
  readonly scrambles: number;
  readonly resets: number;
  readonly seeks: number;
  /** Entries whose state was solved. */
  readonly solves: number;
  readonly actors: number;
  /** Epoch ms of the first and last entry; null on an empty log. */
  readonly from: number | null;
  readonly to: number | null;
};

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

export class CubeLog extends DurableObject {
  private get sql() {
    return this.ctx.storage.sql;
  }

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);

    // blockConcurrencyWhile holds every incoming call until the schema exists,
    // so no method has to check whether it ran first.
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(`
        CREATE TABLE IF NOT EXISTS ev (
          seq  INTEGER PRIMARY KEY AUTOINCREMENT,
          t    INTEGER NOT NULL,
          dt   INTEGER NOT NULL,
          kind TEXT    NOT NULL,
          note TEXT    NOT NULL,
          cube TEXT    NOT NULL,
          view TEXT    NOT NULL,
          by   TEXT    NOT NULL
        );
      `);
      // AUTOINCREMENT, not plain rowid: it forbids reuse of a sequence number
      // even in the presence of deletes. Nothing deletes, but the guarantee is
      // the point of the column rather than an accident of the workload.
      this.sql.exec(`CREATE INDEX IF NOT EXISTS ev_t ON ev (t);`);
    });
  }

  /** Appends one entry and returns it, `seq` assigned. */
  push(input: EvInput): Ev {
    const t = Date.now();
    const prior = this.sql
      .exec<{ t: number }>(`SELECT t FROM ev ORDER BY seq DESC LIMIT 1;`)
      .toArray()[0];
    const dt = prior === undefined ? 0 : Math.max(0, t - prior.t);

    const row = this.sql
      .exec<Row>(
        `INSERT INTO ev (t, dt, kind, note, cube, view, by)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         RETURNING *;`,
        t,
        dt,
        input.kind,
        input.note,
        encodeCube(input.cube),
        encodeView(input.view),
        input.by,
      )
      .toArray()[0];

    return hydrate(row);
  }

  /** The newest entry, or null on a log that has never been written. */
  head(): Ev | null {
    const row = this.sql.exec<Row>(`SELECT * FROM ev ORDER BY seq DESC LIMIT 1;`).toArray()[0];
    return row === undefined ? null : hydrate(row);
  }

  /**
   * The current cube, which is the head entry's state.
   *
   * An empty log reports a solved cube rather than writing an `init` entry, so
   * a read never mutates. The first real action writes the first entry.
   */
  current(): Ev {
    return (
      this.head() ?? {
        seq: 0,
        t: 0,
        dt: 0,
        kind: "init" satisfies Kind,
        note: "solved",
        cube: SOLVED,
        view: VIEW_HOME,
        by: "system",
      }
    );
  }

  /** One entry by sequence number. O(1) at any depth — this is the seek. */
  at(seq: number): Ev | null {
    const row = this.sql.exec<Row>(`SELECT * FROM ev WHERE seq = ?;`, seq).toArray()[0];
    return row === undefined ? null : hydrate(row);
  }

  /**
   * A page of history, newest first.
   *
   * Paging is by cursor, not by offset. `OFFSET n` makes SQLite walk and
   * discard n rows, so page 900 costs 900 times page 1 — the exact shape that
   * makes an unbounded log feel broken once it is genuinely long. A `seq <= ?`
   * cursor is an index seek and costs the same at any depth.
   */
  page(before?: number, limit = DEFAULT_LIMIT): Page {
    const take = Math.min(Math.max(1, limit), MAX_LIMIT);

    const rows = this.sql
      .exec<Row>(
        `SELECT * FROM ev WHERE seq <= ? ORDER BY seq DESC LIMIT ?;`,
        before ?? Number.MAX_SAFE_INTEGER,
        take + 1, // one extra row answers "is there another page" without a count
      )
      .toArray();

    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;

    return {
      rows: page.map(hydrate),
      next: hasMore ? rows[take].seq : null,
      total: this.count(),
    };
  }

  count(): number {
    return this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ev;`).toArray()[0].n;
  }

  /**
   * Aggregates over every entry ever written.
   *
   * SQLite computes these in the object's own storage, so the cost does not
   * cross the network and does not grow with how far back the question reaches.
   */
  stats(): Stats {
    const counts = this.sql
      .exec<{ kind: string; n: number }>(`SELECT kind, COUNT(*) AS n FROM ev GROUP BY kind;`)
      .toArray();

    const of = (kind: Kind) => counts.find((c) => c.kind === kind)?.n ?? 0;

    const span = this.sql
      .exec<{ lo: number | null; hi: number | null; actors: number }>(
        `SELECT MIN(t) AS lo, MAX(t) AS hi, COUNT(DISTINCT by) AS actors FROM ev;`,
      )
      .toArray()[0];

    // Solved states are counted from the encoding: the solved cube has exactly
    // one encoding, so equality on the stored string is equality on the state.
    const solved = encodeCube(SOLVED);
    const solves = this.sql
      .exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ev WHERE cube = ?;`, solved)
      .toArray()[0].n;

    return {
      total: counts.reduce((a, c) => a + c.n, 0),
      turns: of("turn"),
      scrambles: of("scramble"),
      resets: of("reset"),
      seeks: of("seek"),
      solves,
      actors: span.actors,
      from: span.lo,
      to: span.hi,
    };
  }
}

const hydrate = (row: Row): Ev => ({
  seq: row.seq,
  t: row.t,
  dt: row.dt,
  kind: row.kind as Kind,
  note: row.note,
  cube: decodeCube(row.cube),
  view: decodeView(row.view),
  by: row.by,
});
