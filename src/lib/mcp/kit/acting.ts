// Lets the app's own code run for the person behind an MCP call.
//
// The app's helper that says who is signed in asks actingPerson() first. The
// answer only exists inside act(), in this process: no header, cookie or body
// can set it from outside.

import { AsyncLocalStorage } from "node:async_hooks";
import type { Person } from "./types";

/**
 * A cell, not the person itself: timers and pooled connections started during a
 * call keep its context for good, so the cell is emptied when the call is over.
 */
type Cell = { person: Person | null };

// One per process, also when a bundler puts this file in several bundles.
const shared = globalThis as { __mcpActing?: AsyncLocalStorage<Cell> };
const acting = (shared.__mcpActing ??= new AsyncLocalStorage<Cell>());

export function act<T>(person: Person, work: () => Promise<T>): Promise<T> {
  const cell: Cell = { person };
  return acting.run(cell, async () => {
    try {
      return await work();
    } finally {
      cell.person = null;
    }
  });
}

export const actingPerson = <P extends Person = Person>(): P | null => (acting.getStore()?.person as P | null | undefined) ?? null;

/**
 * Wraps the app's own "who is signed in" helper: inside act() it answers with
 * that person, everywhere else it does what it always did.
 *
 *   export const auth = forActing(nextAuth.auth, async (p) => ({ user: { id: p.id, … }, expires: … }));
 */
export function forActing<P extends Person, F extends (...args: never[]) => unknown>(helper: F, answer: (person: P) => unknown): F {
  return new Proxy(helper, {
    apply: (target, self, args: unknown[]) => {
      // Called with arguments it is something else, such as a wrapper around middleware.
      const person = args.length === 0 ? actingPerson<P>() : null;
      return person ? answer(person) : Reflect.apply(target as unknown as (...a: unknown[]) => unknown, self, args);
    },
  });
}
