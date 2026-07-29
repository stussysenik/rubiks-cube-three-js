/**
 * Actor identity.
 *
 * The log records who caused each entry, so two tabs open on one cube read as
 * two actors rather than one. That identity is a cookie, not an account: there
 * is no login here, and a cube log is public to whoever holds its URL. This is
 * the sharing model on purpose — a replay link is meant to be pasteable — and
 * it is stated here so the absence of an auth check reads as a decision.
 */

import { type RouteMiddleware } from "rwsdk/router";
import { newId } from "@/log";

export type AppContext = {
  /** Stable per-browser id. Present on every request. */
  actor: string;
};

const COOKIE = "actor";

const readCookie = (header: string | null, name: string): string | null => {
  if (header === null) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=") || null;
  }
  return null;
};

/**
 * Populates `ctx.actor`, minting one on first sight.
 *
 * Middleware runs before route matching, so every route and every server
 * function sees a populated context and none of them has to handle the
 * first-visit case.
 */
export const withActor =
  (): RouteMiddleware =>
  ({ request, ctx, response }) => {
    const existing = readCookie(request.headers.get("Cookie"), COOKIE);
    const actor = existing ?? newId();
    (ctx as AppContext).actor = actor;

    if (existing === null) {
      response.headers.append(
        "Set-Cookie",
        `${COOKIE}=${actor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000`,
      );
    }
  };
