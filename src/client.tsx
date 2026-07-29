import { fetchTransport, initClient, initClientNavigation } from "rwsdk/client";
import { realtimeTransport } from "rwsdk/realtime/client";

/**
 * The socket receives; fetch sends.
 *
 * `key` names the room; every client using the same key receives the same
 * re-renders, and the server pushes them with `renderRealtimeClients` after it
 * appends to the log. The key is the cube's path, so two people on one cube
 * share a stream and two people on different cubes never do.
 *
 * Only the receiving half of the realtime transport is kept. An action sent
 * over the socket is replayed by the realtime Durable Object as a server-side
 * `fetch`, which carries no `Origin` header, and rwsdk answers 403 to any
 * non-GET action that lacks one — so every turn would come back as a rejection
 * envelope instead of an entry. A browser `fetch` attaches `Origin` itself, so
 * actions go that way. The push half is a GET and is exempt from the check,
 * which is why broadcasts still arrive.
 *
 * `initRealtimeClient` is deliberately not used: it wires the socket to both
 * halves, and it calls `initClient` itself, so pairing it with a second
 * `initClient` hydrates twice and locks the inline RSC payload stream.
 */
const { handleResponse } = initClientNavigation();

const transport: typeof fetchTransport = (ctx) => {
  // Opens the socket and subscribes it to server pushes. Its action half is
  // created and dropped; the fetch transport below is what callers reach.
  realtimeTransport({ key: location.pathname, handleResponse })(ctx);
  return fetchTransport(ctx);
};

initClient({ transport, handleResponse });
