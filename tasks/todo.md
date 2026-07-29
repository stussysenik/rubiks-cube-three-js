# Ledger

The only ledger in this project. Counts and gate results are read from the suites, not typed here.

## Build

- [x] Pure cube domain — group element, move tables, composition, notation
- [x] Sticker projection derived from one grid function, never transcribed
- [x] Derived properties — placement, orientation, twist, flip, parity, four coordinates
- [x] Seeded deterministic scramble
- [x] Domain suite: group laws, conserved quantities, coordinate bijection
- [x] CubeLog Durable Object — append-only SQLite, cursor paging, O(1) seek, aggregates
- [x] Log suite in real workerd against a real Durable Object
- [x] Worker wiring — routes, DO bindings, `new_sqlite_classes` migration, actor middleware
- [x] Server functions — turn, mix, home, seek, back, orient, history
- [x] Realtime — socket route, client transport, broadcast after every append
- [x] Three.js scene — static geometry, derived colour, drag-to-turn, drag-to-orbit
- [x] Client island — local prediction, unconditional server correction, keyboard
- [x] Server-rendered chrome — history panel, ledger aggregates, property readout
- [x] `CLAUDE.md`, `README.md`

## Open

- [ ] Owner's visual review of the viewport and chrome — **the only gate Claude cannot run**
- [ ] Deploy to Cloudflare (`npm run release`) — needs `wrangler login`

## Not doing

Positions recorded in `CLAUDE.md` → Known Position. Each needs a decision to reopen, not a commit.

- Authentication — a log is public to whoever holds its URL, by design
- Solver — a different capability with its own spec
- Middle slices — the move set is U R F D L B
- `noUncheckedIndexedAccess` — costs a `!` per access in permutation code, buys nothing measured

## Review

**Shape.** The domain is the load-bearing part and it is dependency-free, so the same `apply` runs in the Worker, in the browser island, and in the test process. Everything above it is transport or paint. That is the property the whole design rests on: the browser can predict a turn and be corrected without either side owning a second copy of the rules.

**What the tests actually prove.** The domain suite asserts group laws rather than examples — a transcription error in a move table changes an order, breaks an inverse, or violates a conserved quantity, so it cannot pass. The log suite runs in workerd against real SQLite, so the four Infinity Law claims are measured rather than asserted.

**Corrections made during the build.** One recalled sticker-table entry was off by a column, which is what motivated deriving the tables from a single grid function instead of transcribing them. One domain test asserted the wrong count — a quarter turn leaves two faces solid, not one, because the face opposite the turned layer is untouched.

**Corrections made at runtime.** Four defects that every gate passed through, because all four live between the pieces rather than inside one:

- *Every action answered 403.* rwsdk 1.5.9 validates `Origin` on non-GET actions, and its realtime Durable Object replays an action as a server-side `fetch` that sends no `Origin` — so the socket transport cannot call a server function at all. The rejection envelope has no `cube`, which set the state to `undefined` and unmounted the surface on the first turn. Actions now go by `fetch` and the socket keeps only its push half; broadcasts are a GET and were never subject to the check. Owned by the doc comment in `src/client.tsx`.
- *Hydrating twice.* `initRealtimeClient` calls `initClient` itself; calling both locked the inline RSC payload stream.
- *No stylesheet.* `import "./app.css"` in a server component emits no link. `?url` yields the dev and hashed build paths from one specifier.
- *A flat cube.* `VIEW_HOME` was the identity quaternion, which shows one face square-on. It is now the three-quarter orientation, and `scene.ts` no longer writes down a second one.

None of these were reachable from the suites: the domain suite proves group laws in a test process with no document, and the log suite proves the Infinity Law against real SQLite with no browser. The gap they share is the browser boundary, which is the owner's visual review — the gate that caught all four.

**Known soft spot.** Drag-to-turn resolves the tangent axis by projecting world axes into screen space and taking the best dot product against the drag. It is correct at ordinary orientations and degrades when a face is viewed nearly edge-on, where two tangents project to similar directions; the 0.35 score floor rejects those rather than guessing. Whether that threshold feels right is a question for the visual review, not for a gate.
