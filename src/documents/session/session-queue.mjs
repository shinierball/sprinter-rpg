/**
 * The one queue every session-array write runs through. Each session writer reads the whole array (`getAllSessions()`
 * is a clone) and saves the whole array back, so two writers that overlap lose the earlier one's record. A job here
 * runs after every earlier job has settled; a writer reads the sessions inside its job.
 */
let queue = Promise.resolve();

/**
 * Run `fn` after every earlier queued session write has settled.
 * @template T
 * @param {() => Promise<T>|T} fn
 * @returns {Promise<T>}
 */
export function enqueueSessionWrite(fn) {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
}
