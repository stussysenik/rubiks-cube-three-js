/**
 * The page. A server component: it reads the log and composes the surface.
 *
 * Three reads go to the Durable Object — head, one page of history, and the
 * aggregates — and all three are awaited here, in the Worker, before any HTML
 * is sent. The browser therefore receives a page that already shows the cube's
 * real state and its real history, with no request waterfall and nothing to
 * fetch on mount.
 *
 * Only `Studio` crosses into the browser. Everything on this page outside that
 * one element is HTML with no JavaScript behind it.
 */

import { encodeCube, logOf } from "@/log";
import { History, Ledger } from "@/app/ui/History";
import { Studio } from "@/app/ui/Studio";

/** A positive integer query parameter, or null. Anything else is null. */
const num = (raw: string | null): number | null => {
  if (raw === null) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export const Cube = async ({ id, url }: { id: string; url: string }) => {
  const query = new URL(url).searchParams;
  const before = num(query.get("before"));
  const at = num(query.get("at"));

  const log = logOf(id);
  const [head, page, stats] = await Promise.all([
    log.current(),
    log.page(before ?? undefined),
    log.stats(),
  ]);

  return (
    <div className="shell">
      <header className="bar">
        <span className="mark">Cube</span>
        <span className="sep" />
        <span className="k">log</span>
        <span className="v">{id}</span>
        <span className="sep" />
        <span className="k">entries</span>
        <span className="v">{stats.total}</span>
        <span className="grow" />
        <span className="k">drag face</span>
        <span className="v">turn</span>
        <span className="k">drag void</span>
        <span className="v">orbit</span>
        <span className="k">key</span>
        <span className="v">U R F D L B</span>
      </header>

      <main className="main">
        <Studio
          id={id}
          cube={encodeCube(head.cube)}
          view={head.view}
          seq={head.seq}
          at={at}
        />

        <div className="ledger">
          <Ledger stats={stats} />
          <History id={id} page={page} head={head.seq} />
        </div>
      </main>
    </div>
  );
};
