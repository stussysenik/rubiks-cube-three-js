# Cube — Working Agreement

## Session Start (mandatory)

- **Read this file, then `README.md`** — the thesis and the map of the tree. Every direction already settled lives here; never make the user re-say it.
- **Run `npm run check`** before proposing anything. It regenerates binding types, typechecks, and runs both suites. A proposal made against an unknown gate state is a guess.
- The ledger is `tasks/todo.md`. There is no second one. OpenSpec is not in use in this project; if it ever is, `tasks/todo.md` is deleted the same commit.

## The Thesis

**The cube's truth lives on the server. The browser is a renderer with an opinion.**

Every state-changing intent goes to a Worker, is applied by the domain in `src/cube`, is appended to a Durable Object log, and comes back. The browser predicts the result with the same code so the interface feels local, then paints whatever the server actually recorded. The prediction is a courtesy; the correction is unconditional.

This is what the project is for. A cube that computed its own state in the browser would be a Three.js demo, and the log behind it would be a record of claims rather than a record of a cube.

## Three Roles, Never Mixed

- **Teacher session** — direction, shape, specs. Zero implementation.
- **Student session** — implement one settled thing. Direction is closed; reopening it is the failure.
- **Scholar session** — read the reference (Kociemba's cubie definitions, Cloudflare's Durable Object semantics, Redwood's RSC rules) and write down the mechanism before a spec rests on confident vibes.

A teacher session that edits a source file has switched roles without saying so. Say so first, and take the veto.

## Infinity Law

The history is append-only in the strong sense. This is not a performance target; it is the definition of the feature.

- **Nothing is ever deleted, updated, compacted, capped or renumbered.** `reset` appends a reset entry. Undo appends a seek entry. Undoing an undo appends another. `seq` starts at 1 and never restarts.
- **An entry stores the whole state, never a diff.** 40 characters. That is what makes seeking to entry 3 of 50,000 one indexed row read instead of 50,000 replayed turns.
- **Paging is by cursor, never by `OFFSET`.** `OFFSET n` makes SQLite walk and discard n rows, so deep pages cost more than shallow ones — the exact shape that makes an unbounded log feel broken once it is genuinely long.
- **Properties are derived on read, never stored.** A log of pre-computed numbers freezes today's questions into the record. `props()` is a pure function of the state, so a property invented next year is computable over every entry written last year.
- A change that makes any of these four false is a different product. It needs a decision, not a commit.

## Verification Law

**Verify by measurement.** The owner does the visual checks; Claude never drives a browser to judge a look.

- `src/cube/cube.test.ts` — plain Node. Proves **group laws**, not examples: turn orders, inverses, conserved twist/flip/parity, the coordinate bijection. Hand-written "after R this sticker is green" assertions encode the same mistake as the tables and are forbidden.
- `src/log/log.worker-test.ts` — real workerd, real Durable Object, real SQLite. Proves the four Infinity Law claims. A mock would restate them rather than test them.
- Never re-derive a measurement that is on the record. The counts live in the suites; read them, do not re-estimate them.

## Face Law — the design does the talking

Target class: Linear, Figma, Resolve, Xcode. Held beside those, a screenshot that reads as a web page, a demo, or a template has failed — regardless of green gates.

- **The cube is the only colour on screen.** Chrome is achromatic so the artboard carries the colour. Colour elsewhere marks state and nothing else (`--hot` for an illegal state, and nothing more).
- **Neutral voice.** Every chrome string is a **noun** (`History`, `Ledger`), a **value** (`54`, `even`, `12ms`), or a **command** of ≤2 words (`Scramble`, `Older`). Forbidden: second person, instruction, explanation of what a panel is for, roadmap state (`yet`, `coming soon`), apology, exclamation.
- **Structure answers the three questions.** *What is this* = the name in its title row. *What can I do* = a control with a command label. *What just happened* = the value that changed, changing. **An empty log shows zero rows and its real structure — never a sentence about the future.**
- **Density is the signal of a tool.** 11/12/14px type, 24px rows and controls, 8px gutters, 1px hairlines, 2–6px radii. A value not on that scale is a bug in `app.css`.
- **One command registry.** `src/app/ui/commands.ts` yields the buttons and the keyboard from one list. A move that exists in only one of them cannot happen.
- **Pick-up-and-play.** The first turn needs no instruction: drag a face to turn it, drag the void to orbit. Nothing sits behind a mode. Every state is reachable and reversible from the surface, including back to solved.

## Code Law

- **`src/cube` imports nothing.** No React, no DOM, no Cloudflare binding. It runs identically in the Worker, in the browser island, and in a test process — which is the only reason the server and the renderer cannot disagree about what a turn does. An import added here is the defect.
- **One derivation, many renderings.** Sticker tables are computed from `faceletAt`, never transcribed. A hand-typed sticker table still produces a plausible string when it is wrong, and every test passes until one specific turn is made.
- **Geometry is static; colour is derived.** The 26 cubies never leave their home cells. A turn re-parents nine of them to a pivot and puts them back. Cubies left where a rotation put them become a second source of truth, and it will eventually disagree with the server's.
- **Client boundaries are earned, not assumed.** `"use client"` requires a WebGL context, pointer capture, or a keyboard map. Everything else is a server component and ships no JavaScript. There is exactly one client component; adding a second needs a reason in the diff.
- **Neutral code voice.** Comments state mechanism and constraint — and teach the stack, since that is this project's second job. No rhetoric, no first person, no selling the decision, no restating a law that already lives in this file.

## Naming

Names are law. As short as possible without losing meaning.

- Domain vectors keep their canonical names: `cp`, `co`, `ep`, `eo`. They are the literature's names; renaming them to `cornerPermutation` loses the ability to read the reference beside the code.
- Actions are short imperatives: `turn`, `mix`, `home`, `back`, `seek`, `orient`. Not `applyMoveToCube`.
- `PascalCase` types and components, `UPPER` constants and tables, `lowercase` everything else.
- Ask: "would another programmer type this from memory?" If not, it is too long.

## Decision Model — Claude decides, user vetoes

- **Answer first, act second.** Every reply opens with words stating what will be done. Tool calls follow the answer, never precede it.
- Claude makes the calls — stack, scope, sequencing — states each in one line with a one-line why, and moves.
- **Creative outcomes always gate on user review.** The viewport, the chrome, the feel of a turn: shown and approved before they harden. A gate cannot approve a look.
- Only surface a question that is a genuine one-way door. Then: strip it, state a pick, ask a few-words fork.

## Surgical Minimalism

- Every line, name and token is justified or absent. No scaffolding, no placeholders, no "temporary" code. `src/log/test-entry.ts` exists because the pool must resolve DO classes without Redwood's RSC runtime — that is the standard for a file earning its place.
- Minimal ≠ small scope. It means the fewest correct lines that fully solve the exact problem.
- Work outside the requested change is the defect, not extra value.

## Update In Place

- Edit the file that owns the fact. A new document must displace something, or it is drift.
- When a fact moves, delete it from where it was. Two files stating one fact disagree within a week.
- Status and counts are derived at read time or they do not exist. A hand-written "Status (date)" heading is drift with a timestamp on it.

## Known Position

Stated so their absence reads as a decision, not an oversight:

- **No authentication.** A log is public to whoever holds its URL, because a replay link is meant to be pasteable. `src/app/session.ts` mints an actor cookie for attribution only. Adding accounts changes the sharing model and needs a decision.
- **No solver.** The domain computes properties, not solutions. A solver is a different capability with its own spec.
- **No middle slices.** The move set is U R F D L B. A drag that resolves to the middle layer returns null rather than inventing a nearby outer turn.
- **`noUncheckedIndexedAccess` is off.** Permutation code indexes arrays on every line; turning it on buys nothing here and costs a `!` per access. Revisit only with a measured bug it would have caught.

## Git Policy

- One-line message. Label only. The diff tells the story.
- Commit boundaries: gate passed, capability complete, bug fixed. Not every file saved.
- **Claude never commits or stages in an attended session** — the user reviews and commits. This protects the commit boundary as a user decision.
- "If it's not said, it's assumed" — every assumption explicit here or in a spec, or it does not exist.
