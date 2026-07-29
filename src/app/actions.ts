"use server";

/**
 * Server functions — the only way the cube changes.
 *
 * Redwood compiles each export here into an RPC endpoint that a client
 * component can import and call like a local function. The browser never
 * computes a new cube state: it sends an intent ("turn R"), and the server
 * reads the head of the log, applies the move with the same domain code the
 * tests cover, appends the result, and returns it. The renderer's job is to
 * animate toward a state it was given, never to decide one.
 *
 * That split is what makes the history trustworthy. A client that computed its
 * own state could append an entry inconsistent with the one before it, and the
 * log would no longer be a record of a cube — it would be a record of claims.
 *
 * Every function takes the cube id explicitly rather than reading it from a
 * cookie or the referring URL. An action request is a POST whose URL is not
 * guaranteed to carry the page's path, so an explicit argument is the only
 * form that stays correct under client-side navigation.
 */

import { env } from "cloudflare:workers";
import { requestInfo } from "rwsdk/worker";
import { renderRealtimeClients } from "rwsdk/realtime/worker";
import { SOLVED, apply, applyAll, formatAll, parse, scramble } from "@/cube";
import { logOf, type Ev, type Page, type View } from "@/log";
import { type AppContext } from "./session";

const actor = (): string => (requestInfo.ctx as AppContext).actor ?? "anon";

/**
 * Pushes a re-render to every other client watching this cube.
 *
 * The realtime object holds the open sockets and replays the RSC render to
 * each. The caller is not excluded — it re-renders too, which keeps one code
 * path for "the history changed" instead of one for me and one for everyone
 * else.
 */
const broadcast = async (id: string) => {
  await renderRealtimeClients({ durableObjectNamespace: env.REALTIME, key: `/c/${id}` });
};

/** Applies one move in standard notation. Returns the entry that was written. */
export async function turn(id: string, token: string): Promise<Ev> {
  const move = parse(token);
  if (move === null) throw new Error(`bad move: ${token}`);

  const log = logOf(id);
  const head = await log.current();
  const ev = await log.push({
    kind: "turn",
    note: token,
    cube: apply(head.cube, move),
    view: head.view,
    by: actor(),
  });

  await broadcast(id);
  return ev;
}

/**
 * Scrambles from a random seed.
 *
 * The note records the seed and length rather than the expansion, because the
 * generator is deterministic — the twenty-five moves are recoverable from two
 * numbers, and a reader can verify the scramble instead of trusting it.
 */
export async function mix(id: string, length = 25): Promise<Ev> {
  const seed = Math.floor(Math.random() * 0xffffffff);
  const moves = scramble(seed, length);

  const log = logOf(id);
  const head = await log.current();
  const ev = await log.push({
    kind: "scramble",
    note: `seed ${seed} x ${length}`,
    cube: applyAll(head.cube, moves),
    view: head.view,
    by: actor(),
  });

  await broadcast(id);
  return ev;
}

/** Returns the cube to solved. Appends; it does not erase what came before. */
export async function home(id: string): Promise<Ev> {
  const log = logOf(id);
  const head = await log.current();
  const ev = await log.push({
    kind: "reset",
    note: "solved",
    cube: SOLVED,
    view: head.view,
    by: actor(),
  });

  await broadcast(id);
  return ev;
}

/**
 * Restores the state recorded at `seq`.
 *
 * This is also how undo works — there is no separate undo path. Stepping back
 * one entry is a seek to the entry before the head, and it appends a new entry
 * rather than removing one. The consequence is that undo is itself in the
 * history, and undoing an undo is a seek forward, not a stack pop.
 */
export async function seek(id: string, seq: number): Promise<Ev> {
  const log = logOf(id);
  const target = await log.at(seq);
  if (target === null) throw new Error(`no entry at ${seq}`);

  const ev = await log.push({
    kind: "seek",
    note: `seq ${seq}`,
    cube: target.cube,
    view: target.view,
    by: actor(),
  });

  await broadcast(id);
  return ev;
}

/** Steps back one entry. Returns null at the beginning of the log. */
export async function back(id: string): Promise<Ev | null> {
  const log = logOf(id);
  const head = await log.current();
  if (head.seq <= 1) return null;
  return seek(id, head.seq - 1);
}

/**
 * Records a view rotation.
 *
 * Orientation is a property of the cube's presentation, so it belongs in the
 * record — but it changes on every animation frame while a drag is in flight.
 * The client commits one entry when the drag ends. Writing per frame would put
 * hundreds of entries between two turns and make the log unreadable, which is a
 * different failure from making it large.
 */
export async function orient(id: string, view: View): Promise<Ev> {
  const log = logOf(id);
  const head = await log.current();
  const ev = await log.push({
    kind: "orient",
    note: [view.x, view.y, view.z, view.w].map((n) => n.toFixed(2)).join(" "),
    cube: head.cube,
    view,
    by: actor(),
  });

  await broadcast(id);
  return ev;
}

/** One page of history, newest first. Cursor paging; see `CubeLog.page`. */
export async function history(id: string, before?: number): Promise<Page> {
  return logOf(id).page(before);
}

/** Expands a recorded scramble note back into its move list. */
export function expand(note: string): string {
  const match = /^seed (\d+) x (\d+)$/.exec(note);
  if (match === null) return "";
  return formatAll(scramble(Number(match[1]), Number(match[2])));
}
