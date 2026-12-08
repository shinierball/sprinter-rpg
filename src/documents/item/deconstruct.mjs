/**
 * Taking an item apart with the Salvage Skill (core p. 198: taking things apart for parts worth keeping).
 * The crawler picks a held gear or loot item; the Skill's check (the best `salvageCheck` row, rolled Unopposed) decides
 * whether the Skill's share of the materials the item was made of comes back. The item is gone either way. Rule Breaks
 * never block (Directive 2): an explosive device and an untrained Skill are asked, recorded and rolled.
 */
import { SCAVENGED_JUNK_FORM } from '../../data/rules/used-forms.mjs';
import { sizeOptions, sizesInOrder, sizeName } from '../../data/sizes.mjs';
import { isBlueprintLootType, isRecipeBookType, isLootBoxType } from '../../models/items/loot-model.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { withRuleBreak } from '../../utils/rule-break.mjs';
import { cardMessageOptions } from '../../utils/card/chat-mode.mjs';
import { craftText } from '../../utils/crafting/craft-text.mjs';
import { craftedOf } from '../../utils/crafting/craft-flags.mjs';
import { craftContextTags, sanitizeCraftRef } from '../../utils/crafting/crafting-engine.mjs';
import { recipeKeyOf } from '../../utils/crafting/recipe-book.mjs';
import { deconstructBill, deconstructYield } from '../../utils/crafting/deconstruct-bill.mjs';
import { bestSalvageCheck } from '../../utils/crafting/salvage-check.mjs';
import { COG_OUTCOME_CONFIG } from '../session/roll-outcomes.mjs';
import { MINUTES_PER_HOUR } from '../../utils/time/day-clock.mjs';
import { buildRollContext } from '../../utils/roll/roll-context.mjs';
import { collectCraftModifiers, collectBlockedSalvage } from '../../utils/roll/damage-modifiers.mjs';
import { skillStandIn } from '../../utils/skill/skill-stand-in.mjs';
import { isJunkItem } from '../../utils/tag/tag-mechanics.mjs';
import { getItemAllTags } from '../active-tags.mjs';
import { decrementFloorTimer } from '../actor/actor-environment.mjs';
import { isContainer } from '../../utils/gear/containers.mjs';
import { emptyContainer } from './container-moves.mjs';
import { decideSalvage, rollSalvageCheck } from '../actor/craft-salvage.mjs';
import { findItemSource, grantItemUnits, leaveUsedFormById } from '../actor/used-items.mjs';
import { kindOf } from '../../utils/row-kinds/registry.mjs';
import { catalogEntries } from '../../content/catalog-lookup.mjs';
import './migrate-salvage-check-rows.mjs';

/** The identifier of the catalog Salvage Skill, the untrained stand-in. */
const SALVAGE_SKILL_IDENTIFIER = 'salvage';
const JUNK_LABEL = 'Misc. Junk';

const whole = (v, fallback = 0) => Math.max(0, Math.floor(Number(v)) || fallback);
const stackOf = (item) => Math.max(1, whole(item?.system?.quantity, 1));

/** Why an item cannot be taken apart by this crawler, or '' when it can. */
function refusalFor(actor, item) {
  if (!actor || !item) return 'no-item';
  if (item.type !== 'gear' && item.type !== 'loot') return 'not-applicable';
  const lootType = item.system?.lootType;
  if (item.type === 'loot' && (isJunkItem(item) || isBlueprintLootType(lootType) || isRecipeBookType(lootType) || isLootBoxType(lootType))) return 'not-applicable';
  if (item.parent && item.parent.id !== actor.id) return 'in-stash';
  return '';
}

/** Whether the crawler holds an item this action is offered for (the sheet's button). */
export const canDeconstructItem = (actor, item) => refusalFor(actor, item) === '';

/** Whether the crawler owns a Skill carrying a `salvageCheck` row (the inventory row shows its icon only then). */
export function ownsSalvageSkill(actor) {
  return [...(actor?.items ?? [])].some((i) => i?.type === 'skill'
    && (Array.isArray(i.system?.craftModifiers) ? i.system.craftModifiers : []).some((row) => kindOf('craftModifiers', row) === 'salvageCheck'));
}

/** The blueprint block an item was crafted from, with its name, when the provenance still resolves. */
async function blueprintOf(item) {
  const crafted = craftedOf(item);
  if (!crafted?.blueprintUuid || typeof globalThis.fromUuid !== 'function') return null;
  const doc = await Promise.resolve(globalThis.fromUuid(crafted.blueprintUuid)).catch(() => null);
  if (!doc) return null;
  if (crafted.recipeId) {
    const recipes = Array.isArray(doc.system?.book?.recipes) ? doc.system.book.recipes : [];
    const entry = recipes.find((r, i) => recipeKeyOf(r, i) === crafted.recipeId);
    return entry ? { name: entry.name ?? '', blueprint: entry.blueprint } : null;
  }
  return doc.system?.blueprint ? { name: doc.name ?? '', blueprint: doc.system.blueprint } : null;
}

/** The Salvage rows folded for this item's tags (owner-wide rows count whichever Skill the context names): granted, or blocked only by a condition (the explosives limit). */
function salvageRows(actor, tags, extraSources = []) {
  const context = buildRollContext({ actor, phase: 'check', item: null, other: null, tags });
  return {
    granted: bestSalvageCheck(collectCraftModifiers(actor, context, { extraSources }).salvageChecks),
    blocked: bestSalvageCheck(collectBlockedSalvage(actor, context, { extraSources })?.salvageChecks)
  };
}

/**
 * Which Skill rolls, with which row: the best granted check among the crawler's Skills, else the best one blocked only by
 * a condition (a Rule Break), else the catalog Salvage stand-in (untrained, a Rule Break). Null with no Skill at all.
 * `only` limits the choice to one Skill.
 * @returns {{ skill: object, check: { share: number, minutes: number, skillName: string }, explosive: boolean, untrained: boolean }|null}
 */
function pickSalvage(actor, item, only = null) {
  const tags = craftContextTags(sanitizeCraftRef({ dc: 0, tags: [...getItemAllTags(item)] }));
  const rows = salvageRows(actor, tags);
  const owned = (check) => (check && (!only || check.skillId === only.id) ? actor.items.get(check.skillId) ?? only : null);
  const grantedSkill = owned(rows.granted);
  if (grantedSkill) return { skill: grantedSkill, check: rows.granted, explosive: false, untrained: false };
  const blockedSkill = owned(rows.blocked);
  if (blockedSkill) return { skill: blockedSkill, check: rows.blocked, explosive: true, untrained: false };
  if (only) return null;
  const stand = skillStandIn(actor, SALVAGE_SKILL_IDENTIFIER);
  if (!stand) return null;
  // The stand-in carries no rows of its own; the catalog definition's rows are folded as its source (Rank 0).
  const definition = catalogEntries('skills').find((e) => e.system?.identifier === SALVAGE_SKILL_IDENTIFIER);
  const standRows = salvageRows(actor, tags, [{ ...stand, system: { ...definition?.system, ...stand.system } }]);
  const check = standRows.granted ?? standRows.blocked;
  return check ? { skill: stand, check, explosive: !standRows.granted, untrained: true } : null;
}

/** Create the recovered materials; returns `[{ label, units }]`. */
async function giveBack(actor, recovered) {
  const given = [];
  for (const entry of recovered) {
    const units = entry.kept;
    if (entry.junk) {
      await leaveUsedFormById(actor, SCAVENGED_JUNK_FORM, units);
      given.push({ label: JUNK_LABEL, units });
      continue;
    }
    const found = findItemSource(actor, entry.identifier);
    if (found) {
      await grantItemUnits(actor, found, units);
      given.push({ label: found.doc.name || entry.label, units });
      continue;
    }
    const all = (Array.isArray(entry.query?.all) ? entry.query.all : []).filter((t) => typeof t === 'string' && t);
    // A line with no item behind it becomes a plain crafting loot named for it, made the way an origin is.
    const plain = { name: entry.label || craftText('COG.Deconstruct.Material'), system: { lootType: 'crafting', tags: all, outcomes: [] } };
    await grantItemUnits(actor, { source: 'catalog', doc: plain }, units);
    given.push({ label: entry.label, units });
  }
  return given;
}

/** The stack loses `units`; the last units delete the item. */
async function takeUnits(actor, item, units) {
  const stack = stackOf(item);
  if (units >= stack) {
    // What a container held goes to its own holder first (12.36 D5), so nothing is deleted with it.
    if (isContainer(item)) await emptyContainer(item);
    if (typeof item.delete === 'function') await item.delete();
    else await actor.deleteEmbeddedDocuments('Item', [item.id]);
  } else {
    await item.update({ 'system.quantity': stack - units });
  }
}

const listText = (list) => list.map((l) => `${l.label} x${l.units}`).join(', ');

function cardHtml(d) {
  const title = craftText('COG.Deconstruct.CardTitle', { actor: d.actorName, item: d.itemName, times: d.units > 1 ? ` x${d.units}` : '' });
  const check = craftText('COG.Deconstruct.CardCheck', { skill: d.skillName, outcome: d.outcomeLabel, dc: d.dc ?? '', minutes: d.minutes });
  const result = d.recovered.length ? craftText('COG.Deconstruct.Recovered', { list: listText(d.recovered) }) : craftText('COG.Deconstruct.Nothing');
  let html = `<p class="cog-card-title"><strong>${escapeAttr(title)}</strong></p><p>${escapeAttr(d.source)}</p><p>${escapeAttr(check)}</p><p>${escapeAttr(result)}</p>`;
  for (const line of d.ruleBreaks) html += `<p class="cog-text-warning">${escapeAttr(line)}</p>`;
  return html;
}

/**
 * Take `units` of an item apart: roll the Salvage check, spend its minutes, give back the Skill's share of the bill on a
 * Success, and remove the units (a failed check recovers nothing; the item is gone either way). The yields are created
 * before the stack shrinks, so a failure never loses both.
 * @param {Actor} actor
 * @param {Item} item
 * @param {{ units?: number, sizeId?: string, skill?: Item|null, options?: object }} [params] `sizeId` is the Table 43 size used
 *   when the item remembers no blueprint; `options` are the roll and Rule Break options (`ruleBreak`, `interactive`)
 * @returns {Promise<{ done: boolean, refusal?: string, success?: boolean, recovered?: Array<{ label: string, units: number }>, minutes?: number, ruleBreak?: boolean, ruleBreaks: string[] }>}
 */
async function deconstructItem(actor, item, { units = 1, sizeId = '', skill = null, options = {} } = {}) {
  const ruleBreaks = [];
  const refusal = refusalFor(actor, item);
  if (refusal) return { done: false, refusal, ruleBreaks };
  const count = Math.min(stackOf(item), Math.max(1, whole(units, 1)));
  const made = await blueprintOf(item);
  const bill = deconstructBill({ blueprint: made?.blueprint ?? null, units: count, sizeId });
  const pick = pickSalvage(actor, item, skill);
  if (!pick) return { done: false, refusal: 'no-skill', ruleBreaks };

  if (pick.untrained) {
    const go = await decideSalvage({
      blocked: true, title: craftText('COG.Deconstruct.UntrainedTitle'), message: '',
      breakMessage: craftText('COG.Deconstruct.UntrainedMessage', { skill: pick.skill.name }),
      recorded: craftText('COG.Deconstruct.UntrainedRecorded'), options, ruleBreaks
    });
    if (!go) return { done: false, refusal: 'cancelled', ruleBreaks };
  }
  if (pick.explosive) {
    const go = await decideSalvage({
      blocked: true, title: craftText('COG.Deconstruct.ExplosiveTitle'), message: '',
      breakMessage: craftText('COG.Deconstruct.ExplosiveMessage'),
      recorded: craftText('COG.Deconstruct.ExplosiveRecorded'), options, ruleBreaks
    });
    if (!go) return { done: false, refusal: 'cancelled', ruleBreaks };
  }

  const rolled = await rollSalvageCheck(actor, pick.skill, options);
  // A declined roll dialog spends nothing: no minutes, no item.
  if (!rolled) return { done: false, refusal: 'roll-declined', ruleBreaks };
  const minutes = pick.check.minutes;
  await decrementFloorTimer(minutes / MINUTES_PER_HOUR, { actorUuid: actor.uuid });
  const recovered = rolled.success ? await giveBack(actor, deconstructYield(bill.lines, pick.check.share)) : [];
  await takeUnits(actor, item, count);

  const sourceText = bill.source === 'blueprint' ? craftText('COG.Deconstruct.SourceBlueprint', { name: made?.name ?? '' })
    : bill.source === 'enchantment' ? craftText('COG.Deconstruct.SourceEnchantment', { name: made?.name ?? '' })
      : craftText('COG.Deconstruct.SourceSize', { size: sizeName(sizeId) });
  const outcomeLabel = COG_OUTCOME_CONFIG[rolled.judged.outcome]?.label ?? String(rolled.judged.outcome);
  const data = {
    speaker: globalThis.ChatMessage?.getSpeaker?.({ actor }),
    content: cardHtml({
      actorName: actor.name, itemName: item.name, units: count, source: sourceText, skillName: pick.skill.name,
      outcomeLabel, dc: rolled.record.dc ?? null, minutes, recovered, ruleBreaks
    })
  };
  await globalThis.ChatMessage?.create?.(ruleBreaks.length ? withRuleBreak(data) : data, cardMessageOptions(actor));
  return { done: true, success: rolled.success, recovered, minutes, ruleBreak: ruleBreaks.length > 0, ruleBreaks };
}

/** What the dialog shows before the roll: the Skill, its minutes and what a Success recovers (for the first size and one unit). */
function previewText(pick, bill) {
  const recovers = deconstructYield(bill.lines, pick.check.share).map((l) => ({ label: l.label || JUNK_LABEL, units: l.kept }));
  const data = { skill: pick.skill.name, minutes: pick.check.minutes, list: listText(recovers) };
  return craftText(recovers.length ? 'COG.Deconstruct.Preview' : 'COG.Deconstruct.PreviewNothing', data);
}

async function askDeconstruct(item, { stack, askSize, previewFor }) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  const first = sizesInOrder()[0]?.id ?? '';
  const fallback = { units: 1, sizeId: askSize ? first : '' };
  if (typeof DialogV2?.wait !== 'function') return fallback;
  const rows = [
    stack > 1 ? `<div class="form-group"><label>${escapeAttr(craftText('COG.Deconstruct.Units', { stack }))}</label><input type="number" name="units" min="1" max="${escapeAttr(String(stack))}" value="1"></div>` : '',
    askSize ? `<div class="form-group"><label>${escapeAttr(craftText('COG.Deconstruct.Size'))}</label><select name="size">${sizeOptions(first).map((o) => `<option value="${escapeAttr(o.value)}"${o.selected ? ' selected' : ''}>${escapeAttr(o.label)}</option>`).join('')}</select></div>` : '',
    `<p class="cog-deconstruct-preview">${escapeAttr(previewFor({ units: 1, sizeId: askSize ? first : '' }))}</p>`
  ].join('');
  const picked = await DialogV2.wait({
    window: { title: craftText('COG.Deconstruct.DialogTitle', { name: item.name }) },
    content: rows,
    buttons: [
      {
        action: 'deconstruct', label: craftText('COG.Deconstruct.Button'), default: true,
        callback: (event, button) => ({
          units: Math.min(stack, Math.max(1, whole(button.form?.elements?.units?.value, 1))),
          sizeId: askSize ? (button.form?.elements?.size?.value || first) : ''
        })
      },
      { action: 'cancel', label: craftText('COG.Deconstruct.Cancel') }
    ],
    // The preview line follows the size and units while the dialog is open.
    render: (event, dialog) => {
      const root = dialog?.element;
      const line = root?.querySelector?.('.cog-deconstruct-preview');
      if (!line) return;
      const update = () => {
        const units = Math.min(stack, Math.max(1, whole(root.querySelector('[name=units]')?.value, 1)));
        const sizeId = askSize ? (root.querySelector('[name=size]')?.value || first) : '';
        line.textContent = previewFor({ units, sizeId });
      };
      for (const name of ['units', 'size']) {
        const input = root.querySelector(`[name=${name}]`);
        input?.addEventListener('change', update);
        input?.addEventListener('input', update);
      }
    },
    rejectClose: false,
    modal: true
  });
  return picked && typeof picked === 'object' ? picked : null;
}

/**
 * The Deconstruct action of the item sheet and the inventory row: ask how many units (a stack) and the size (an item with
 * no remembered blueprint), then `deconstructItem`. A refusal says why in a notice.
 * @param {Actor} actor
 * @param {Item} item
 * @param {object} [options] roll and Rule Break options (`ruleBreak`, `interactive`); `units` and `sizeId` answer the dialog's
 *   questions (a macro or a test), and with either the dialog is not shown
 */
export async function startDeconstruct(actor, item, options = {}) {
  const refusal = refusalFor(actor, item);
  if (refusal) {
    globalThis.ui?.notifications?.warn?.(craftText(refusal === 'in-stash' ? 'COG.Deconstruct.InStash' : 'COG.Deconstruct.NotApplicable'));
    return { done: false, refusal, ruleBreaks: [] };
  }
  const pick = pickSalvage(actor, item);
  if (!pick) {
    globalThis.ui?.notifications?.warn?.(craftText('COG.Deconstruct.NoSkill'));
    return { done: false, refusal: 'no-skill', ruleBreaks: [] };
  }
  const made = await blueprintOf(item);
  const first = sizesInOrder()[0]?.id ?? '';
  const previewFor = ({ units, sizeId }) => previewText(pick, deconstructBill({ blueprint: made?.blueprint ?? null, units, sizeId: made ? '' : sizeId }));
  const given = options.units !== undefined || options.sizeId !== undefined;
  const choice = given || options.interactive === false
    ? { units: Math.min(stackOf(item), Math.max(1, whole(options.units, 1))), sizeId: made ? '' : (options.sizeId || first) }
    : await askDeconstruct(item, { stack: stackOf(item), askSize: !made, previewFor });
  if (!choice) return { done: false, refusal: 'cancelled', ruleBreaks: [] };
  return deconstructItem(actor, item, { units: choice.units, sizeId: choice.sizeId, options });
}
