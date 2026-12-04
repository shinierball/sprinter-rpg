/**
 * A per-scene debounce for work the active GM runs after a burst of changes (a token drag fires many). Calls for one scene
 * inside the window share one entry; one timer then runs the work once. Callers keep their own guards (who may run it, what
 * to skip): this only collapses calls.
 */

/**
 * @template E
 * @param {object} options
 * @param {number} options.delayMs the window: the first call for a scene starts it, the run waits this long
 * @param {(scene: object, entry: E) => (Promise<void>|void)} options.run the work, given the scene and its shared entry
 * @param {() => E} [options.start] makes a window's entry (what callers accumulate into with `add`)
 * @returns {(scene: object, add?: (entry: E) => void) => Promise<void>} queue a scene; the promise settles when the run is done, a fault being logged
 */
export function createSceneQueue({ delayMs, run, start = () => ({}) }) {
  const pending = new Map();
  return function queue(scene, add) {
    const key = scene?.id ?? '';
    let slot = pending.get(key);
    if (!slot) {
      const entry = start();
      slot = { entry };
      slot.promise = new Promise((resolve) => {
        setTimeout(async () => {
          pending.delete(key);
          try { await run(scene, entry); } catch (err) { console.error('sprinter-rpg | scene queue run failed', err); }
          resolve();
        }, delayMs);
      });
      pending.set(key, slot);
    }
    if (typeof add === 'function') add(slot.entry);
    return slot.promise;
  };
}
