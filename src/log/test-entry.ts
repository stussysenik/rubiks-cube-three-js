/**
 * Worker entry used only by the log suite.
 *
 * The pool loads a Worker entry to resolve the Durable Object classes named in
 * `wrangler.jsonc`. Pointing it at `src/worker.tsx` would pull Redwood's RSC
 * runtime into the test isolate, which refuses to load outside a
 * `react-server` import condition — and none of that is under test here. This
 * entry exports the same classes the real Worker does and nothing else, so the
 * bindings resolve against the same code that ships.
 */

export { CubeLog } from "./CubeLog";
export { RealtimeDurableObject } from "rwsdk/realtime/durableObject";

export default {
  fetch: () => new Response(null, { status: 404 }),
} satisfies ExportedHandler;
