import { render, route } from "rwsdk/router";
import { defineApp } from "rwsdk/worker";
import { realtimeRoute } from "rwsdk/realtime/worker";
import { env } from "cloudflare:workers";

import { Document } from "@/app/document";
import { setCommonHeaders } from "@/app/headers";
import { withActor, type AppContext as Ctx } from "@/app/session";
import { Cube } from "@/app/pages/cube";
import { isId, newId } from "@/log";

export type AppContext = Ctx;

/**
 * Durable Object classes are exported from the Worker entry, not registered.
 * Wrangler matches `class_name` in wrangler.jsonc against these exports, so a
 * binding whose class is not exported here fails at deploy rather than at call.
 */
export { CubeLog } from "@/log";
export { RealtimeDurableObject } from "rwsdk/realtime/durableObject";

export default defineApp([
  setCommonHeaders(),
  withActor(),

  // The socket endpoint Redwood's realtime client connects to. It sits outside
  // `render` because it answers with a WebSocket upgrade, not a document.
  realtimeRoute(() => env.REALTIME),

  render(Document, [
    // A bare visit mints a cube and moves to its address, so the URL in the
    // bar is always the shareable one. No state lives at "/".
    route("/", () => new Response(null, { status: 302, headers: { Location: `/c/${newId()}` } })),

    route("/c/:id", ({ params, request }) => {
      if (!isId(params.id)) return new Response("Not found", { status: 404 });
      return <Cube id={params.id} url={request.url} />;
    }),
  ]),
]);
