/**
 * src/apps/workbench/kinds/deity.mjs
 * The deity's side of its Workbench kind: the strip's signature Stat and Title controls (the sheet's own inputs over the draft), the
 * Skills pick list the sheet shares, and the catalogs the gift, rival and offering parts read. Everything else of the sheet stays in
 * Advanced.
 */
import { SYSTEM_PATH } from '../../../constants.mjs';
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { registerWorkbenchControls } from '../kinds.mjs';
import { GIFT_ZONES } from '../../../data/workbench/parts/deity/gifts.mjs';
import { buffs, debuffs, deities, buffRecords, debuffRecords } from '../catalogs.mjs';

registerWorkbenchControls('deity', {
  partials: [`${SYSTEM_PATH}/templates/items/parts/workbench-deity-control.hbs`],
  /** The sheet's context already holds `deityStatOptions` and `deitySignatureSkills` (`buildDeityContext`, which reads only the draft's `system`); nothing is added. */
  context() {},
  /** The lists the deity's parts read from `ctx`: the world's buffs, debuffs and deities, and the whole records a gift copies. */
  /** The `giftZone` list: the god's own gifts, then the three worship tiers. */
  blankOptions: { giftZones: () => GIFT_ZONES.map((value) => ({ value, label: t(`COG.Workbench.Deity.Zone.${value}`) })) },
  /**
   * The sheet's drop zones (`data-deity-drop`), printed on the signature line and on each tier gift's line so a buff or debuff
   * dragged from the sidebar lands there as it would on the sheet. The tier is the entry's own, read from the draft.
   */
  sentenceAttributes(sentence, context) {
    if (sentence.path === 'system.signatureEffects') return { 'data-deity-drop': 'signature' };
    const prefix = 'system.tierEffects.';
    if (!sentence.path.startsWith(prefix)) return null;
    const tier = context?.system?.tierEffects?.[Number(sentence.path.slice(prefix.length))]?.tier;
    return Number.isInteger(tier) ? { 'data-deity-drop': String(tier) } : null;
  },
  catalogs: (context) => ({ buffs: buffs(context), debuffs: debuffs(context), deities: deities(), buffRecords: buffRecords(context), debuffRecords: debuffRecords(context) })
});
