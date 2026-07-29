/**
 * The history panel. A server component — it ships no JavaScript.
 *
 * Rows are read from the Durable Object's SQLite and rendered to HTML in the
 * Worker. Paging and seeking are links, so the panel needs no client state, no
 * fetch, and no loading skeleton: Redwood's client navigation turns a link into
 * an RSC request and swaps the rendered result in place.
 *
 * Every row is also a seek target. Because entries carry whole states rather
 * than diffs, jumping to entry 3 of 50,000 costs one indexed row read, so the
 * oldest row in the log is exactly as cheap to visit as the newest.
 */

import { props, toFacelets } from "@/cube";
import { type Ev, type Page } from "@/log";
import { type Stats } from "@/log/CubeLog";

const KIND_LABEL = {
  init: "Init",
  turn: "Turn",
  scramble: "Scramble",
  reset: "Reset",
  seek: "Seek",
  orient: "Orient",
} as const;

export const History = ({ id, page, head }: { id: string; page: Page; head: number }) => (
  <section className="panel history">
    <header className="title">
      <h2>History</h2>
      <span className="v">{page.total}</span>
    </header>

    <div className="rows">
      {page.rows.map((ev) => (
        <Entry key={ev.seq} id={id} ev={ev} current={ev.seq === head} />
      ))}
      {page.rows.length === 0 && <div className="rows-empty" />}
    </div>

    <footer className="more">
      {page.next === null ? (
        <span className="dim">origin</span>
      ) : (
        <a className="act" href={`/c/${id}?before=${page.next}`}>
          Older
        </a>
      )}
    </footer>
  </section>
);

const Entry = ({ id, ev, current }: { id: string; ev: Ev; current: boolean }) => {
  const p = props(ev.cube);
  return (
    <a
      className={current ? "ev is-current" : "ev"}
      href={`/c/${id}?at=${ev.seq}`}
      title={`${toFacelets(ev.cube)}`}
    >
      <span className="ev-seq">{ev.seq}</span>
      <span className={`ev-kind k-${ev.kind}`}>{KIND_LABEL[ev.kind]}</span>
      <span className="ev-note">{ev.note}</span>
      <span className="ev-home">{p.cubiesHome}</span>
      <span className="ev-dt">{ev.dt === 0 ? "—" : `${fmtMs(ev.dt)}`}</span>
    </a>
  );
};

/**
 * Aggregates over the whole log, not over the loaded page.
 *
 * These are SQL aggregates inside the Durable Object, so the numbers describe
 * every entry ever written even though only fifty are on screen.
 */
export const Ledger = ({ stats }: { stats: Stats }) => (
  <section className="panel">
    <header className="title">
      <h2>Ledger</h2>
      <span className="v">{stats.total}</span>
    </header>
    <dl className="props">
      <Stat k="Turns" v={stats.turns} />
      <Stat k="Scrambles" v={stats.scrambles} />
      <Stat k="Resets" v={stats.resets} />
      <Stat k="Seeks" v={stats.seeks} />
      <Stat k="Solved states" v={stats.solves} />
      <Stat k="Actors" v={stats.actors} />
      <div className="row">
        <dt>Span</dt>
        <dd>
          <span className="v">{span(stats.from, stats.to)}</span>
        </dd>
      </div>
    </dl>
  </section>
);

const Stat = ({ k, v }: { k: string; v: number }) => (
  <div className="row">
    <dt>{k}</dt>
    <dd>
      <span className="v">{v}</span>
    </dd>
  </div>
);

const fmtMs = (ms: number): string => {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m`;
  return `${Math.round(ms / 3_600_000)}h`;
};

const span = (from: number | null, to: number | null): string => {
  if (from === null || to === null) return "—";
  return fmtMs(to - from);
};
