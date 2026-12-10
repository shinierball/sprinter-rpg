/**
 * src/data/workbench/parts/prayer.mjs
 * "Prayer" (10.60 section 6.2, group `uses`): the god a scroll of prayer adds to whoever reads it (`system.deity`). The part is listed
 * on every usable loot window, since the group is; on any create type but the scroll its note says only a scroll of prayer adds its
 * god. The blank is the deity (a pick over the world's and the catalog's).
 */
import { registerWorkbenchPart } from '../registry.mjs';
import { USABLE_LOOT_CREATE_TYPES } from '../../builders/loot-create-types.mjs';

const SCROLL_CREATE_TYPE = 'loot-scroll';

const hasDeity = (system) => Boolean(String(system?.deity ?? '').trim());

registerWorkbenchPart({
  id: 'prayer',
  group: 'uses',
  createTypes: USABLE_LOOT_CREATE_TYPES,
  labelKey: 'COG.Workbench.Uses.Part.Prayer.Label',
  hintKey: 'COG.Workbench.Uses.Part.Prayer.Hint',
  slot: 'socket',
  mark: { kind: 'medal', colour: 'holy' },
  nameWordKey: 'COG.Workbench.Uses.NameWord.Prayer',
  blanks: ['deity'],
  // The first deity of this world and the catalog (`ctx.deities`, the pick list); '' when there is none.
  add: (system, ctx) => ({ 'system.deity': hasDeity(system) ? system.deity : String(ctx?.deities?.[0]?.value ?? '') }),
  addNote: (system, ctx) => {
    if (ctx?.createType !== SCROLL_CREATE_TYPE) return 'COG.Workbench.Uses.Note.PrayerOnlyScroll';
    return ctx?.deities?.[0]?.value ? '' : 'COG.Workbench.Uses.Note.NoDeityToPick';
  },
  find: (system) => (hasDeity(system) ? [{ path: 'system.deity' }] : []),
  remove: () => ({ 'system.deity': '' })
});
