# Cube

A Rubik's cube whose truth lives on the server, with a history that is never truncated.

Built on [RedwoodSDK](https://docs.rwsdk.com) — React Server Components on Cloudflare Workers — with Three.js for the viewport and a SQLite-backed Durable Object for the log.

## The thesis

A cube in a browser is a solved problem and an uninteresting one. This is the interesting version: **the browser is not allowed to decide what the cube is.**

Every intent — a turn, a scramble, a reset, an orbit — goes to the Worker. The Worker applies it with the domain in `src/cube`, appends the resulting state to a Durable Object, and returns the entry. The browser predicts the same result locally so the animation starts on the same frame as your input, then paints whatever the server actually recorded.

The prediction is a courtesy. The correction is unconditional. That is what makes the history a record of a cube rather than a record of claims — and it is only possible because the domain is dependency-free and runs unmodified on both sides of the wire.

## What each Redwood primitive is doing

| Primitive | Where | Job |
|---|---|---|
| `defineApp` + `route` | `src/worker.tsx` | Routing, and the 302 that mints a shareable cube URL |
| Middleware | `src/app/session.ts` | Mints the actor cookie before any route runs |
| Server components | `src/app/pages/cube.tsx`, `ui/History.tsx` | Read the log and render it to HTML. Ship no JavaScript |
| `"use server"` functions | `src/app/actions.ts` | The only way the cube changes |
| `"use client"` island | `src/app/ui/Studio.tsx` | The one client boundary — WebGL, pointer capture, keyboard |
| Realtime | `worker.tsx`, `client.tsx` | Pushes an RSC re-render to everyone on the same cube |
| Durable Object | `src/log/CubeLog.ts` | Single writer, embedded SQLite, gapless sequence |

Open the same `/c/<id>` URL in two windows. A turn in one appears in the other's history, because `renderRealtimeClients` replays the server render to every socket on that key.

## The infinity history

"Infinity" is a claim about four properties, each tested in `src/log/log.worker-test.ts`:

- **Nothing is ever removed.** `reset` appends a reset entry. Undo appends a seek entry. `seq` starts at 1 and never restarts.
- **Every entry holds a whole state**, not a diff — 40 base-36 characters for `cp`/`co`/`ep`/`eo`, plus the view quaternion. Seeking to entry 3 of 50,000 is one indexed row read.
- **Paging is by cursor**, not `OFFSET`, so the oldest page costs what the newest costs.
- **Properties are derived on read.** The log stores states; `props()` computes twist, flip, parity, the four coordinates and the rest from them. A property invented later is computable over every entry written earlier.

Every row in the history panel is a seek target. Click one and the cube goes there — and the going is itself recorded.

## The cube domain

`src/cube` imports nothing at all. It models the cube as a group element (Kociemba's cubie representation) rather than 54 coloured squares, because twist, flip and permutation parity are invisible in a sticker string.

The sticker tables are *derived* from one grid function, never transcribed — a hand-typed sticker table still produces a plausible 54-character string when it is wrong, and every test passes until one specific turn is made.

`src/cube/cube.test.ts` proves group laws rather than examples: every quarter turn has order 4, the sexy move has order 6, the superflip is an involution that moves no cubie, turning never breaks twist/flip/parity, and equal coordinates always mean equal cubes.

## Controls

| Input | Effect |
|---|---|
| Drag a face | Turn that layer |
| Drag the void | Orbit; committed to the log on release |
| `U R F D L B` | Turn clockwise |
| `Shift` + key | Turn counter-clockwise |
| `Alt` + key | Half turn |
| `Backspace` | Step back one entry |

## Commands

```sh
npm run dev        # vite dev server
npm run check      # generate binding types, typecheck, both suites
npm run test:cube  # domain suite, plain Node
npm run test:log   # log suite, real workerd + Durable Object
npm run release    # build and deploy to Cloudflare
```

## Tree

```
src/
  cube/          pure domain — no React, no DOM, no Cloudflare
    model.ts       group element, move tables, composition, notation
    facelets.ts    sticker projection and the 26-cubie grid, all derived
    props.ts       every derived property, including the four coordinates
    scramble.ts    seeded and deterministic, so a scramble is two numbers
  log/           the infinity history
    CubeLog.ts     Durable Object: append-only SQLite, cursor paging, O(1) seek
    types.ts       entry shape and the 40-character state encoding
  app/
    actions.ts     "use server" — the only mutations
    session.ts     actor cookie middleware
    pages/cube.tsx server component: reads the log, composes the surface
    ui/
      Studio.tsx   the one client component
      scene.ts     Three.js scene graph, no React
      History.tsx  server-rendered history and aggregates
      commands.ts  one registry behind the buttons and the keyboard
```

## Deploying

`wrangler.jsonc` declares both Durable Objects with a `new_sqlite_classes` migration. The migration tag is permanent — changing it re-creates the objects and drops every log.

```sh
npx wrangler login
npm run release
```
