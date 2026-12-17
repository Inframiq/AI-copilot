/**
 * For paid work that outlives its request. The server finishes and charges
 * for it even when the reply is lost (the connection dropped, a gateway gave
 * up waiting), so "it failed, try again" would be wrong as often as right:
 * ask the server what became of it instead.
 */

const statusOf = (err: unknown): number | undefined => (err as { status?: number } | null)?.status;

/** No answer, or not one from the work itself. 502 is the API's own "it
 * failed, no credits were used". */
export function lostReply(err: unknown): boolean {
  const status = statusOf(err);
  return status === 0 || (status !== undefined && status >= 500 && status !== 502);
}

const EVERY_MS = 3000;
/** Asked this many times in a row without an answer, it is out of reach. */
const UNREACHABLE_AFTER = 8;
/** Longer than the server lets any of it run (PREP_SET_WINDOW). */
const GIVE_UP_AFTER_MS = 6 * 60_000;

/** Asks until `done`. A dropped request is asked again; a refusal (4xx), or
 * too long without an answer, is thrown. */
export async function pollUntil<T>(ask: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
  const until = Date.now() + GIVE_UP_AFTER_MS;
  let missed = 0;
  for (;;) {
    try {
      const value = await ask();
      missed = 0;
      if (done(value)) return value;
      if (Date.now() > until) throw new Error("Taking too long. Refresh the page to check again.");
    } catch (err) {
      const status = statusOf(err);
      const refused = status === undefined || (status >= 400 && status < 500);
      if (refused || ++missed >= UNREACHABLE_AFTER) throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
  }
}
