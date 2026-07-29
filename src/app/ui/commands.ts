/**
 * One command registry.
 *
 * Every action the interface can perform is declared once, here. The transport
 * buttons, the keyboard map and the labels in the history are three renderings
 * of this list rather than three implementations of the same eighteen moves. A
 * move added here appears on the keyboard and in the chrome without either
 * being edited, and a move that exists in only one of them cannot happen.
 */

import { FACES, type Face, type Turn } from "@/cube";

export type Cmd = {
  /** Stable identifier, also the notation token. */
  readonly id: string;
  /** Chrome label: a noun or a ≤2-word command, never a sentence. */
  readonly label: string;
  readonly face: Face;
  readonly turns: Turn;
  /** Physical key. Shift selects the reverse turn, Alt the half turn. */
  readonly key: string;
};

const SUFFIX = { 1: "", 2: "2", 3: "'" } as const satisfies Record<Turn, string>;

/** 18 turns: six faces, three amounts each. */
export const TURN_CMDS: readonly Cmd[] = FACES.flatMap((face) =>
  ([1, 3, 2] as const).map((turns) => ({
    id: `${face}${SUFFIX[turns]}`,
    label: `${face}${SUFFIX[turns]}`,
    face,
    turns,
    key: face.toLowerCase(),
  })),
);

/** Resolves a keystroke to a turn. Returns null for keys we do not own. */
export const cmdForKey = (event: KeyboardEvent): Cmd | null => {
  if (event.metaKey || event.ctrlKey) return null;
  const turns: Turn = event.altKey ? 2 : event.shiftKey ? 3 : 1;
  return (
    TURN_CMDS.find((c) => c.key === event.key.toLowerCase() && c.turns === turns) ?? null
  );
};
