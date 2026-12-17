/**
 * The item sheet's context after the shared window context: the cloned system data, catalogs, row editor and the
 * type-specific builders. Shared by every window that renders item parts.
 */
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';
import { getAvailableBuffs, getAvailableDebuffs, getAvailableRollTables, getAvailableSpells, getCompendiumSkills } from './catalogs.mjs';
import { buildCommonContext, cloneSystem } from './context-common.mjs';
import { buildValueContext } from './context-value.mjs';
import { buildRowEditorContext } from './context-rows.mjs';
import { buildSkillContext } from './context-skill.mjs';
import { buildSpellContext } from './context-spell.mjs';
import { buildAttackContext } from './context-attack.mjs';
import { buildGearContext } from './context-gear.mjs';
import { buildAsTriggerContext } from './context-as-triggers.mjs';
import { buildTimingContext } from './context-timing.mjs';
import { buildLootContext } from './context-outcomes.mjs';
import { buildSpaceUpgradeContext } from './context-space-upgrade.mjs';
import { buildClassContext, buildRaceContext } from './context-race-class.mjs';
import { buildDeityContext } from './context-deity.mjs';
import { buildPatronContext } from './context-patron.mjs';
import { buildSummaryContext } from './context-summary.mjs';
import { itemViewer } from '../../documents/actor/item-viewer.mjs';
import { buildFindingsContext } from './context-findings.mjs';
import { buildTransformContext } from './context-transform.mjs';
import { buildDebuffSuppressesContext, buildDebuffSeverityContext, buildDebuffRepeatContext, buildDebuffLightGateContext, buildDebuffCuredByContext, buildDebuffEscapeContext } from './context-debuff.mjs';
import { buildActivationContext } from './context-activation.mjs';
import { buildBuffAppliedContext } from './context-applied-buffs.mjs';
import { buildDebuffTimersContext } from './context-debuff-timers.mjs';
import { isLootBoxType } from '../../models/items/loot-model.mjs';
import { buildAchievementTierContext, buildLootBoxContext, buildRewardBoxesContext } from './context-loot-box.mjs';
import { itemBoxHost } from './box-host.mjs';
import { buildTrapContext } from './context-trap.mjs';
import { buildUsableWhileContext } from './context-usable-while.mjs';
import { buildRecipeBookContext } from './context-recipe-book.mjs';
import { buildWriteRecipeContext } from './context-write-recipe.mjs';
import { canDeconstructItem } from '../../documents/item/deconstruct.mjs';
import { buildContainerContext } from './context-container.mjs';

/** Type-specific context, keyed by `item.type`, run after the shared context. */
export const ITEM_CONTEXT_BUILDERS = Object.freeze({
  skill: (context, item) => { buildSkillContext(context, item); buildAsTriggerContext(context); buildUsableWhileContext(context, item); },
  spell: (context, item) => { buildSpellContext(context, item); buildAsTriggerContext(context); buildUsableWhileContext(context, item); },
  attack: (context, item) => { buildAttackContext(context, item); buildUsableWhileContext(context, item); },
  gear: buildGearContext,
  loot: (context, item) => { buildLootContext(context, item); buildLootBoxContext(context, itemBoxHost(item)); buildTrapContext(context); },
  achievement: (context, item) => { buildRewardBoxesContext(context, item); buildAchievementTierContext(context); context.canBroadcast = Boolean(item.actor); },
  race: buildRaceContext,
  class: buildClassContext,
  deity: buildDeityContext,
  patron: buildPatronContext,
  buff: (context, item) => { buildActivationContext(context, item); buildBuffAppliedContext(context, item); buildDebuffTimersContext(context); buildAsTriggerContext(context); },
  debuff: (context, item) => { buildTransformContext(context, item); buildDebuffSuppressesContext(context, item); buildDebuffSeverityContext(context, item); buildDebuffRepeatContext(context, item); buildDebuffLightGateContext(context, item); buildDebuffCuredByContext(context, item); buildDebuffEscapeContext(context, item); },
  space_upgrade: buildSpaceUpgradeContext
});

/**
 * Fill `context` (already holding the window's base context) for `item`.
 * @param {object} context
 * @param {Item} item
 * @param {{rowPreview?: object, requirementsOpen?: boolean, rankBreaksOpen?: Map<string, boolean>, viewer?: object}} [state] The window's own in-play
 *   state; `viewer` is a built `itemViewer` (a draft window passes one with `drafting`), else one is built for the item's parent Actor.
 */
export async function prepareItemContext(context, item, { rowPreview, requirementsOpen, rankBreaksOpen, viewer } = {}) {
  // Builders normalise and decorate the system data; they work on a copy so nothing leaks into the document.
  context.system = cloneSystem(item.system);
  // The header names the type in words (`TYPES.Item.<type>`), never the raw type id; a module's own type falls back to its id.
  const typeKey = `TYPES.Item.${item.type}`;
  const typeWords = globalThis.game?.i18n?.localize?.(typeKey);
  context.typeLabel = typeWords && typeWords !== typeKey ? typeWords : item.type;
  const [skills, buffs, debuffs, spells, tables] = await Promise.all([
    getCompendiumSkills(), getAvailableBuffs(), getAvailableDebuffs(), getAvailableSpells(), getAvailableRollTables()
  ]);
  buildCommonContext(context, item, { skills, buffs, debuffs, spells, tables });
  buildValueContext(context, item);
  // An `enchant_item` outcome may roll any table, so its picker also lists the table packs.
  if ((Array.isArray(item.system?.outcomes) ? item.system.outcomes : []).some((o) => o?.type === 'enchant_item')) {
    context.availableEnchantTables = await getAvailableRollTables({ packs: true });
  }
  // A loot box's table pickers list the world's tables and the table packs; only the GM sees the rows.
  if (item.type === 'loot' && isLootBoxType(item.system?.lootType) && globalThis.game?.user?.isGM) {
    context.availableBoxTables = await getAvailableRollTables({ packs: true });
  }
  buildRowEditorContext(context, item, { preview: rowPreview });
  context.requirementsOpen = Boolean(requirementsOpen);
  context.rankBreaksOpen = rankBreaksOpen;
  ITEM_CONTEXT_BUILDERS[item.type]?.(context, item);
  // An item a crawler holds can be taken apart with the Salvage Skill (12.34)
  context.canDeconstruct = item.parent?.documentName === 'Actor' && canDeconstructItem(item.parent, item);
  // A container shows what it holds (12.36)
  buildContainerContext(context, item);
  if (item.type === 'loot') await buildRecipeBookContext(context, item);
  if (item.type === 'loot' || item.type === 'gear') buildWriteRecipeContext(context, item);
  // Descriptions are rich text: the editor helper takes the enriched HTML.
  if (typeof item.system?.description === 'string') {
    const TE = foundry.applications.ux.TextEditor.implementation;
    context.descriptionHtml = await TE.enrichHTML(item.system?.description ?? '', { relativeTo: item, secrets: item.isOwner });
    // An empty description shows a muted line instead of nothing, so the field has a visible size (13.5).
    if (!String(item.system?.description ?? '').trim()) {
      const emptyLine = escapeAttr(localiseKey('COG.Item.DescriptionEmpty'));
      context.descriptionHtml = `<p class="cog-description-empty">${emptyLine}</p>`;
    }
    // Its schema field is what `{{formInput}}` turns into the toggled editor (13.1; templates/items/parts/description-editor.hbs).
    context.descriptionField = item.system.constructor.schema?.getField?.('description') ?? null;
  }
  buildTimingContext(context, item);
  buildFindingsContext(context, item);
  await buildSummaryContext(context, item, { viewer: viewer ?? itemViewer({ actor: item.parent?.documentName === 'Actor' ? item.parent : null }) });
  return context;
}
