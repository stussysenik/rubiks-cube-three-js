/**
 * Access to a cube's log.
 *
 * A Durable Object is addressed by name, and the name here is the cube id from
 * the URL. `idFromName` is a pure hash, so every request for `/c/k3f9x2` — from
 * any client, in any region — reaches the same object with no lookup table and
 * no registry to keep consistent.
 */

import { env } from "cloudflare:workers";

export { CubeLog, type Stats } from "./CubeLog";
export * from "./types";

/**
 * Cube ids are lowercase base-36, 4 to 24 characters.
 *
 * The id reaches the Durable Object namespace directly from the URL, so it is
 * validated on the way in rather than trusted. An unconstrained name is not a
 * memory-safety problem here, but it does let a caller mint unbounded distinct
 * objects from arbitrary strings.
 */
const ID = /^[0-9a-z]{4,24}$/;

export const isId = (value: string): boolean => ID.test(value);

/** A fresh cube id. 8 base-36 characters from the platform CSPRNG. */
export const newId = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((b) => (b % 36).toString(36)).join("");
};

export const logOf = (id: string) => {
  if (!isId(id)) throw new Error(`bad cube id: ${id}`);
  return env.CUBE_LOG.get(env.CUBE_LOG.idFromName(id));
};
