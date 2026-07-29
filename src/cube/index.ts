/**
 * The cube domain: pure, dependency-free, and the only place cube rules live.
 *
 * Nothing in this folder imports React, the DOM, or a Cloudflare binding. That
 * is deliberate — it runs identically in the Worker, in the browser island, and
 * in a test process, so the server and the renderer can never disagree about
 * what a turn does. Everything above this folder is transport or paint.
 */

export * from "./model";
export * from "./facelets";
export * from "./props";
export * from "./scramble";
