/**
 * Mob Stream pacing (house rule, built on the book's Adversary Power table, core p. 268, Table 49): how many mobs one
 * wave of the stream spawns. The field is held at the stream band's count for the party (`maxAlive`), and each wave
 * refills it by at most the Weak count for the party (`perWave`), so a party that kills fast is not swamped and one that
 * does not is held at `maxAlive`. Unending: there is no total cap here.
 */
import { adversaryPower, bandPercent } from '../../data/rules/adversary-power.mjs';
import { firstScalar } from '../first-scalar.mjs';

/** Why a plan spawns nothing because its input is unusable. */
const STREAM_PLAN_REASON = Object.freeze({ party: 'party-size', band: 'unknown-band' });

const WEAK_BAND = 'weak';

/**
 * @param {{ partySize: unknown, band: unknown, alive: unknown }} input `alive` is the stream's mobs still on the scene and not defeated
 * @returns {{ spawn: number, maxAlive: number, perWave: number, band: string, reason?: string }}
 *   `spawn` = max(0, min(perWave, maxAlive - alive)); an unusable party size or band spawns 0 and carries a `reason` (a `STREAM_PLAN_REASON` value)
 */
export function planStreamWave({ partySize, band, alive } = {}) {
  const bandId = String(firstScalar(band, ''));
  const none = (reason) => ({ spawn: 0, maxAlive: 0, perWave: 0, band: bandId, reason });
  if (bandPercent(bandId) === null) return none(STREAM_PLAN_REASON.band);
  const table = adversaryPower({ partySize });
  if (!table) return none(STREAM_PLAN_REASON.party);
  const cell = (id) => table.rows.find((r) => r.id === id).count;
  const maxAlive = cell(bandId);
  const perWave = cell(WEAK_BAND);
  const onField = Math.max(0, Math.trunc(Number(firstScalar(alive, 0))) || 0);
  return { spawn: Math.max(0, Math.min(perWave, maxAlive - onField)), maxAlive, perWave, band: bandId };
}
