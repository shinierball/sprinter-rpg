/**
 * The "Start Mob Stream" dialog (GM only): pick the mob kind (the mob pool with bosses left out, at this Floor), optionally a spawn
 * zone of the scene or a visible generator to ride, whether the stream ends with the combat and a total. The Rule Break asks (a
 * stage with no stream, a boss) are the engine's: this only collects the choice and hands it to `startMobStream`.
 */
import { startMobStream } from '../documents/imbalance/mob-stream.mjs';
import { mobPool } from '../documents/combat/sim/mob-pool.mjs';
import { listGenerators } from '../documents/generator/generator-scene.mjs';
import { sceneSpawnZones } from '../documents/hub/spawn-zone.mjs';
import { escapeAttr } from '../utils/escape-attr.mjs';
import { langText } from '../utils/lang-text.mjs';

const dialogText = langText({
  'COG.Imbalance.Stream.Dialog.Title': 'Start a Mob Stream',
  'COG.Imbalance.Stream.Dialog.Mob': 'Mob',
  'COG.Imbalance.Stream.Dialog.Zone': 'Arrive in zone',
  'COG.Imbalance.Stream.Dialog.Generator': 'Ride a generator',
  'COG.Imbalance.Stream.Dialog.None': 'None',
  'COG.Imbalance.Stream.Dialog.WithCombat': 'Stop when the combat ends',
  'COG.Imbalance.Stream.Dialog.Total': 'Most mobs in all (0 = unending)',
  'COG.Imbalance.Stream.Dialog.Start': 'Start',
  'COG.Imbalance.Stream.Dialog.NoMobs': 'No mob can stream here: the pool has none for this Floor.'
});

const option = (value, label) => `<option value="${escapeAttr(value)}">${escapeAttr(label)}</option>`;
const field = (label, control) => `<div class="form-group"><label>${escapeAttr(label)}</label>${control}</div>`;

/** The dialog's form for a scene. @returns {Promise<string>} HTML, or '' when no mob can stream */
async function dialogContent(scene) {
  const mobs = await mobPool({ bosses: false });
  if (!mobs.length) return '';
  const none = option('', dialogText('COG.Imbalance.Stream.Dialog.None'));
  const zones = Object.keys(sceneSpawnZones(scene)).map((key) => option(key, key)).join('');
  const generators = listGenerators(scene).map((row) => option(row.token.uuid, row.token.name ?? row.key)).join('');
  return field(dialogText('COG.Imbalance.Stream.Dialog.Mob'), `<select name="mob">${mobs.map((m) => option(m.uuid, m.name)).join('')}</select>`)
    + field(dialogText('COG.Imbalance.Stream.Dialog.Zone'), `<select name="zone">${none}${zones}</select>`)
    + field(dialogText('COG.Imbalance.Stream.Dialog.Generator'), `<select name="generator">${none}${generators}</select>`)
    + field(dialogText('COG.Imbalance.Stream.Dialog.WithCombat'), '<input type="checkbox" name="withCombat" checked>')
    + field(dialogText('COG.Imbalance.Stream.Dialog.Total'), '<input type="number" name="total" min="0" step="1" value="0">');
}

/** A stream that rides a generator is about the mob the generator makes: the Mob select does not apply while a generator is picked. */
function wireMobSelect(element) {
  const mob = element?.querySelector?.('select[name="mob"]');
  const generator = element?.querySelector?.('select[name="generator"]');
  if (!mob || !generator) return;
  const apply = () => { mob.disabled = Boolean(generator.value); };
  generator.addEventListener('change', apply);
  apply();
}

/**
 * Ask which Mob Stream to start on the current scene and start it.
 * @returns {Promise<object|null>} the stream's record, or null when the GM cancelled or a Rule Break was declined
 */
export async function openMobStreamDialog() {
  const scene = globalThis.canvas?.scene;
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (!scene || typeof DialogV2?.prompt !== 'function' || !globalThis.game?.user?.isGM) return null;
  const content = await dialogContent(scene);
  if (!content) {
    globalThis.ui?.notifications?.warn?.(dialogText('COG.Imbalance.Stream.Dialog.NoMobs'));
    return null;
  }
  const answer = await DialogV2.prompt({
    window: { title: dialogText('COG.Imbalance.Stream.Dialog.Title') },
    content,
    render: (event, dialog) => wireMobSelect(dialog?.element ?? event?.target?.element),
    ok: {
      label: dialogText('COG.Imbalance.Stream.Dialog.Start'),
      callback: (event, button) => {
        const els = button.form?.elements;
        const generatorUuid = String(els?.generator?.value ?? '');
        return {
          // With a generator picked the mob is the generator's, not the select's
          actorUuid: generatorUuid ? '' : String(els?.mob?.value ?? ''), zone: String(els?.zone?.value ?? ''), generatorUuid,
          stopWithCombat: els?.withCombat?.checked === true, totalCap: Number(els?.total?.value) || 0
        };
      }
    },
    rejectClose: false,
    modal: true
  });
  return answer && typeof answer === 'object' ? startMobStream({ ...answer, scene }) : null;
}
