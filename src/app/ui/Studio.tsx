"use client";

/**
 * The interactive island: viewport, transport, and the live property readout.
 *
 * This is the only client component in the application. Everything else — the
 * history, the aggregates, the page shell — is server-rendered and arrives as
 * HTML. What earns a client boundary here is precisely the part that cannot be
 * server-rendered: a WebGL context, pointer capture, and a keyboard map.
 *
 * The domain runs on both sides of the wire. When a turn is requested, the
 * browser applies it with the same `apply` the Worker uses, animates toward the
 * result immediately, and then paints whatever the server actually recorded.
 * The prediction is right almost always, so the interface feels local; the
 * correction is unconditional, so a second player's turn or a rejected move
 * cannot leave a stale cube on screen.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  apply,
  props,
  toFacelets,
  type Cube,
  type Face,
  type Turn,
} from "@/cube";
import { decodeCube, type View } from "@/log/types";
import { back, home, mix, orient, seek, turn } from "@/app/actions";
import { CubeScene } from "./scene";
import { TURN_CMDS, cmdForKey, type Cmd } from "./commands";

export type StudioProps = {
  readonly id: string;
  /** Head entry: encoded state, view, and sequence number. */
  readonly cube: string;
  readonly view: View;
  readonly seq: number;
  /** Sequence the user asked to inspect, from the history panel. */
  readonly at: number | null;
};

/** An entry the renderer can paint from. */
type Entry = { cube: Cube; seq: number; view: View };

/**
 * Whether a server response carries a state to paint.
 *
 * A rejected action resolves to an envelope rather than an entry, and `back`
 * resolves to null at the start of the log. Painting either one writes
 * `undefined` into the cube state, and the next render reads `cp` off it and
 * unmounts the tree — a failed turn takes the whole surface with it. The guard
 * keeps the last good state on screen instead.
 */
const isEntry = (ev: unknown): ev is Entry =>
  typeof ev === "object" && ev !== null && "cube" in ev && "seq" in ev;

export const Studio = (initial: StudioProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<CubeScene | null>(null);
  /** Guards against a second action landing mid-animation. A ref, not state:
   *  it is read inside callbacks that must see the current value, not the one
   *  captured when they were created. */
  const busyRef = useRef(false);

  /** Head state, client-side. Server responses overwrite it; nothing else does. */
  const [cube, setCube] = useState<Cube>(() => decodeCube(initial.cube));
  const [seq, setSeq] = useState(initial.seq);
  const [busy, setBusy] = useState(false);
  const cubeRef = useRef(cube);
  cubeRef.current = cube;

  const p = useMemo(() => props(cube), [cube]);

  /** Applies a server entry: animate if it was a single turn, otherwise cut. */
  const land = useCallback((next: Cube, spin?: { face: Face; turns: Turn }) => {
    const facelets = toFacelets(next);
    const scene = sceneRef.current;
    if (scene === null) return Promise.resolve();
    return spin === undefined
      ? Promise.resolve(scene.paint(facelets))
      : scene.spin(spin.face, spin.turns, facelets);
  }, []);

  const request = useCallback(
    async (face: Face, turns: Turn) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);

      // Predict locally so the animation starts on the same frame as the input.
      const predicted = apply(cubeRef.current, { face, turns });
      const token = `${face}${turns === 2 ? "2" : turns === 3 ? "'" : ""}`;
      const spin = land(predicted, { face, turns });

      try {
        const ev = await turn(initial.id, token);
        await spin;
        if (!isEntry(ev)) return;
        setCube(ev.cube);
        setSeq(ev.seq);
        // Unconditional: the server's state wins even when it matches.
        sceneRef.current?.paint(toFacelets(ev.cube));
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [initial.id, land],
  );

  const run = useCallback(
    async (action: () => Promise<{ cube: Cube; seq: number; view: View } | null>) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      try {
        const ev = await action();
        if (!isEntry(ev)) return;
        setCube(ev.cube);
        setSeq(ev.seq);
        sceneRef.current?.paint(toFacelets(ev.cube));
        sceneRef.current?.setView(ev.view);
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [],
  );

  /**
   * Scene lifetime is tied to the canvas, not to a render.
   *
   * The dependency list is empty on purpose: the scene owns a WebGL context and
   * a render loop, and rebuilding it whenever a prop changed would drop the
   * context every turn. State reaches it through method calls instead.
   */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;

    const scene = new CubeScene(canvas, {
      onTurn: ({ face, turns }) => void request(face, turns),
      onOrbit: (view) => void orient(initial.id, view),
    });
    sceneRef.current = scene;
    scene.setView(initial.view);
    scene.paint(toFacelets(decodeCube(initial.cube)));

    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The keyboard is the command registry, not a second switch statement. */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;

      if (event.key === "Backspace") {
        event.preventDefault();
        void run(() => back(initial.id));
        return;
      }

      const cmd = cmdForKey(event);
      if (cmd === null) return;
      event.preventDefault();
      void request(cmd.face, cmd.turns);
    };

    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [initial.id, request, run]);

  /** A row clicked in the history panel arrives as a prop, not as an event. */
  useEffect(() => {
    if (initial.at === null || initial.at === seq) return;
    void run(() => seek(initial.id, initial.at as number));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.at]);

  return (
    <div className="studio">
      <div className="viewport">
        <canvas ref={canvasRef} className="canvas" />
        <div className="viewport-tag">
          <span className="k">seq</span>
          <span className="v">{seq}</span>
        </div>
      </div>

      <div className="rail">
        <section className="panel">
          <header className="title">
            <h2>Transport</h2>
            <span className="v">{busy ? "busy" : "ready"}</span>
          </header>
          <div className="acts">
            <button className="act" onClick={() => void run(() => mix(initial.id))}>
              Scramble
            </button>
            <button className="act" onClick={() => void run(() => back(initial.id))}>
              Back
            </button>
            <button className="act" onClick={() => void run(() => home(initial.id))}>
              Reset
            </button>
          </div>
        </section>

        <section className="panel">
          <header className="title">
            <h2>Turns</h2>
            <span className="v">18</span>
          </header>
          <div className="keys">
            {TURN_CMDS.map((cmd) => (
              <Key key={cmd.id} cmd={cmd} onRun={() => void request(cmd.face, cmd.turns)} />
            ))}
          </div>
        </section>

        <section className="panel">
          <header className="title">
            <h2>Properties</h2>
            <span className="v">{p.solved ? "solved" : "scrambled"}</span>
          </header>
          <dl className="props">
            <Row k="Cubies home" v={`${p.cubiesHome} / 20`} bar={p.cubiesHome / 20} />
            <Row k="Stickers home" v={`${p.faceletsHome} / 54`} bar={p.faceletsHome / 54} />
            <Row k="Faces solid" v={`${p.facesSolved} / 6`} bar={p.facesSolved / 6} />
            <Row k="Corners placed" v={`${p.cornersPlaced} / 8`} />
            <Row k="Corners oriented" v={`${p.cornersOriented} / 8`} />
            <Row k="Edges placed" v={`${p.edgesPlaced} / 12`} />
            <Row k="Edges oriented" v={`${p.edgesOriented} / 12`} />
            <Row k="Twist" v={String(p.twist)} />
            <Row k="Flip" v={String(p.flip)} />
            <Row k="Parity" v={p.parityOk ? "even" : "odd"} warn={!p.parityOk} />
            <Row k="Legal" v={p.legal ? "yes" : "no"} warn={!p.legal} />
          </dl>
        </section>

        <section className="panel">
          <header className="title">
            <h2>Coordinates</h2>
            <span className="v">4</span>
          </header>
          <dl className="props">
            <Row k="Corner twist" v={`${p.twistIndex} / 2186`} />
            <Row k="Edge flip" v={`${p.flipIndex} / 2047`} />
            <Row k="Corner perm" v={`${p.cornerPermIndex} / 40319`} />
            <Row k="Edge perm" v={`${p.edgePermIndex} / 479001599`} />
          </dl>
        </section>
      </div>
    </div>
  );
};

const Key = ({ cmd, onRun }: { cmd: Cmd; onRun: () => void }) => (
  <button className="key" onClick={onRun} title={cmd.id}>
    {cmd.label}
  </button>
);

const Row = ({ k, v, bar, warn }: { k: string; v: string; bar?: number; warn?: boolean }) => (
  <div className={warn === true ? "row warn" : "row"}>
    <dt>{k}</dt>
    <dd>
      {bar !== undefined && (
        <span className="meter" aria-hidden>
          <span className="fill" style={{ transform: `scaleX(${bar})` }} />
        </span>
      )}
      <span className="v">{v}</span>
    </dd>
  </div>
);
