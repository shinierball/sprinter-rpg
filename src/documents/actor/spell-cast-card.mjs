/**
 * The chat card and message flags of a spell cast (3.43). Pure and synchronous: every function reads the finished cast
 * and returns HTML or data, and none awaits anything.
 *
 * The `cast` record is `{ isAura, isSelfLight, isGrantedSpell, cooldownGate, castRange, cost, manaRuleBreak, newMana,
 * healInfo, auraData, nonAuraTempBars, offersAttack, conditionTags, isBurstOrArea, conditionRounds,
 * appliedConditionTargets, buffBlocks }`, where `cost` is the `resolveSpellCost` result.
 */
import { attackText } from '../../utils/attack/attack-text.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { itemTouchFeet } from '../../utils/attack/touch-reach.mjs';
import { castRangeText } from '../../utils/attack/cast-range-text.mjs';
import { escapeAttr, trustedHtml } from '../../utils/escape-attr.mjs';
import { cardItemNameHtml } from '../../utils/card/item-name.mjs';
import { conditionRefName } from '../../utils/item-describer/shared.mjs';
import { normalizeBaseDamage, baseDamageText, baseDamageTypeText } from '../../utils/damage/base-damage.mjs';
import { schoolLineHtml } from '../../utils/card/school-line.mjs';
import { ruleBreakBadgeHtml } from '../../utils/rule-break-visibility.mjs';
import { castLinkFlags } from '../../utils/attack/spell-cast-link.mjs';
import { spellConditionActionsHtml, targetFilterLabel } from './spell-card-parts.mjs';
import { getItemAllTags } from '../active-tags.mjs';
import { getCurrentFloor } from './actor-environment.mjs';
import { castRankOf, castRankDataAttr } from '../../utils/skill/rank-source.mjs';
import { resolveReachedRankBreaks } from '../../utils/skill/rank-breaks.mjs';
import { outOfRangeLineHtml } from '../../utils/attack/attack-range.mjs';
import { cooldownLabel, hasCooldown } from '../../utils/time/cooldowns.mjs';
import { spellCardDuration, effectiveDuration } from '../../utils/time/durations.mjs';
import { TIME_UNITS } from '../../utils/time/timing.mjs';
import { buildRollContext, rollContextDataAttr } from '../../utils/roll/roll-context.mjs';
import { favoredLabels, offersAreaTemplate, spellRole, spellRoleLabel } from '../../utils/tag/tag-mechanics.mjs';
import {
  auraActiveBlockHtml, tempBarsLineHtml, damageSourcesPreviewHtml, areaTemplateButtonHtml, areaBonusLinesHtml
} from './use-card-parts.mjs';
import { getAttackDifficulty } from './attack-targets.mjs';
import { getContestData } from './contest-blocks.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { areaSystemAt } from '../../utils/area/area-geometry.mjs';
import { castOptionDataAttr } from '../../utils/skill/cast-options.mjs';
import { castOptionLabel, castOptionText } from '../../utils/skill/cast-option-label.mjs';
import { conditionLabel } from './condition-data.mjs';
import { countedFloorOf } from '../../utils/floor/mob-floor.mjs';

const TARGET_TEXT = Object.freeze({ 'COG.SpellCard.TargetAuraAndArea': 'Self + {filter}' });
const targetText = langText(TARGET_TEXT);

/**
 * The Target line of a spell card: Self for an aura (Self plus the area's filter when it has an area too), the heal's
 * target, else the area's target filter. A spell with none of those has no stated target, so the line is left out ('').
 * @param {object} sys the spell's system data
 * @param {{ isAura?: boolean, auraAndArea?: boolean, healInfo?: object|null }} [cast]
 * @returns {string}
 */
export function castTargetText(sys, { isAura = false, auraAndArea = false, healInfo = null } = {}) {
  if (auraAndArea) return targetText('COG.SpellCard.TargetAuraAndArea', { filter: targetFilterLabel(sys?.area?.targetFilter) });
  if (isAura) return 'Self';
  if (healInfo) return healInfo.isSelfTarget ? 'Self only' : targetFilterLabel(healInfo.target);
  if (sys?.area?.hasArea) return targetFilterLabel(sys.area.targetFilter);
  return '';
}

/**
 * The failed-cast card shown when the caster lacks the Mana and does not confirm a Rule Break.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {{ manaCost: number, currentMana: number }} cost
 * @returns {string}
 */
export function spellFailedCardHtml(actor, spell, cost) {
  const { manaCost, currentMana } = cost;
  return `
        <div class="cog-chat-card cog-spell-card cog-spell-failed" style="font-family: var(--font-primary, sans-serif); border: 2px solid var(--cog-danger);">
          <div class="cog-chat-card-header" style="display: flex; align-items: center; gap: 8px; border-bottom: 2px solid var(--cog-danger); padding-bottom: 4px; margin-bottom: 6px;">
            <img class="cog-bg-icon-box" src="${escapeAttr(spell.img || 'icons/svg/aura.svg')}" style="width: 36px; height: 36px; border: 1px solid var(--cog-border-strong); border-radius: 4px; filter: grayscale(100%);" />
            <div>
              <h3 class="cog-text-accent" style="margin: 0; font-size: 16px; font-weight: bold;">${cardItemNameHtml(spell)} — FAILED</h3>
              <span class="cog-text-muted" style="font-size: 11px; text-transform: uppercase; font-weight: bold;">Insufficient Mana (${escapeAttr(currentMana)} / ${escapeAttr(manaCost)} MP)</span>
            </div>
          </div>
          <div class="cog-text-accent cog-bg-danger-tint" style="font-size: 12px; border: 1px solid var(--cog-danger-border); padding: 6px 8px; border-radius: 3px;">
            <i class="fa-solid fa-triangle-exclamation"></i> <strong>${escapeAttr(actor.name)}</strong> attempted to cast <strong>${escapeAttr(spell.name)}</strong>, but lacks sufficient Mana! (Required: <strong>${escapeAttr(manaCost)} MP</strong>, Available: <strong>${escapeAttr(currentMana)} MP</strong>)
          </div>
        </div>
      `;
}

/** The card's opening: header, then the spell quote. */
function castHeaderHtml(spell, sys, isFreeCast, itemRuleBreak = false) {
  let content = `
      <div class="cog-chat-card cog-spell-card ${isFreeCast ? 'cog-free-cast' : ''}" style="font-family: var(--font-primary, sans-serif);">
        <div class="cog-chat-card-header" style="display: flex; align-items: center; gap: 8px; border-bottom: 2px solid var(--cog-danger); padding-bottom: 4px; margin-bottom: 6px;">
          <img class="cog-bg-icon-box" src="${escapeAttr(spell.img || 'icons/svg/aura.svg')}" style="width: 36px; height: 36px; border: 1px solid var(--cog-border-strong); border-radius: 4px;" />
          <div>
            <h3 class="cog-text-strong" style="margin: 0; font-size: 16px; font-weight: bold;">${cardItemNameHtml(spell)}${itemRuleBreak ? ` ${ruleBreakBadgeHtml()}` : ''}</h3>
            <span class="cog-text-danger" style="font-size: 11px; text-transform: uppercase; font-weight: bold;">${escapeAttr(spellRoleLabel(spellRole(spell)))}${baseDamageTypeText(sys.baseDamage) ? ` • ${escapeAttr(baseDamageTypeText(sys.baseDamage))}` : ''}${isFreeCast ? ' • FREE CAST' : ''}</span>
          </div>
        </div>
    `;

  if (sys.quote) {
    content += `<div class="cog-text-secondary" style="font-style: italic; font-size: 12px; margin-bottom: 8px; border-left: 3px solid var(--cog-gold); padding-left: 6px;">“${escapeAttr(sys.quote)}”</div>`;
  }
  return content;
}

/** The Mana / Range / Target / Duration / Cooldown / Favored row, then the out-of-range line. */
function castInfoRowHtml(spell, sys, opts, cast) {
  const { cost, isAura, auraOnly, newMana, healInfo, castRange } = cast;
  const { isFreeCast, manaCost, favoredPenalty } = cost;
  const spellTags = spell.allTags || getItemAllTags(spell);
  const manaDisplay = isFreeCast
    ? `<span class="cog-text-success" style="font-weight: bold;"><i class="fa-solid fa-gift"></i> 0 MP (Free Cast)</span>`
    : (manaCost > 0 ? `<span class="cog-text-info" style="font-weight: bold;">${escapeAttr(manaCost)} MP</span>${favoredPenalty > 0 ? ` <small class="cog-text-accent" style="font-weight: bold;">(+1 non-favored)</small>` : ''} <small class="cog-text-muted">(${escapeAttr(newMana)} MP left)</small>` : '<span class="cog-text-info" style="font-weight: bold;">None</span>');

  const sourceBadge = opts.originItem || opts.isConsumable || opts.isItemEffect
    ? `<div><strong>Source:</strong> <span class="cog-text-magic" style="font-weight: bold;"><i class="fa-solid fa-wand-magic-sparkles"></i> ${escapeAttr(opts.originItem?.name || 'Item / Consumable Effect')}</span></div>`
    : '';

  const resolvedSpellBreaks = resolveReachedRankBreaks(spell, castRankOf(spell, opts));
  const rangeDisplay = castRangeText(sys, resolvedSpellBreaks, auraOnly, itemTouchFeet(spell));
  const targetDisplay = castTargetText(areaSystemAt(spell, castRankOf(spell, opts)), { isAura, auraAndArea: Boolean(isAura && !auraOnly), healInfo });
  const spellRank = castRankOf(spell, opts);
  const bonusUnit = TIME_UNITS[effectiveDuration(spell, { rank: spellRank }).type]?.label ?? 'rounds';
  const durationDisplay = resolvedSpellBreaks.durationBonus > 0
    ? `${spellCardDuration(spell, { rank: spellRank })} (+${resolvedSpellBreaks.durationBonus} ${bonusUnit})`
    : spellCardDuration(spell, { rank: spellRank });

  const favored = favoredLabels(spellTags);
  const outOfRangeHtml = outOfRangeLineHtml(castRange.outOfRange);
  return `
      <div class="cog-bg-surface-alt" style="display: flex; flex-wrap: wrap; gap: 6px; font-size: 11px; margin-bottom: 8px; border: 1px solid var(--cog-divider); padding: 4px 6px; border-radius: 3px;">
        <div><strong>Mana:</strong> ${manaDisplay}</div>
        ${sourceBadge}
        ${opts.castRank ? `<div><strong>${escapeAttr(attackText('COG.SpellCast.ScrollRank', { rank: spellRank }))}</strong></div>` : ''}
        ${rangeDisplay ? `<div><strong>Range:</strong> ${escapeAttr(rangeDisplay)}</div>` : ''}
        ${targetDisplay ? `<div><strong>Target:</strong> ${escapeAttr(targetDisplay)}</div>` : ''}
        <div><strong>Duration:</strong> ${escapeAttr(durationDisplay)}</div>
        ${opts.resolvedCastOption ? `<div><strong>${escapeAttr(castOptionText('COG.CastOption.Line', { label: castOptionLabel(opts.resolvedCastOption, conditionLabel) }))}</strong></div>` : ''}
        ${hasCooldown(spell, { rank: spellRank }) ? `<div><strong>Cooldown:</strong> ${escapeAttr(cooldownLabel(spell, { rank: spellRank }))}</div>` : ''}
        ${favored.length ? `<div><strong>Favored:</strong> ${escapeAttr(favored.join(', '))}</div>` : ''}
        ${sys.aiFavor ? `<div><strong>AI Favor:</strong> +${escapeAttr(sys.aiFavor)}</div>` : ''}
      </div>
      ${outOfRangeHtml}
    `;
}

/** The first line of the heal block: what the cast did, or will do each round. */
function healHeadline(healInfo) {
  if (healInfo.readable === false) return `Heal formula "${healInfo.formulaText}" could not be read`;
  if (healInfo.full && !healInfo.isSelfTarget) return 'Restores to full Health';
  if (healInfo.isSelfTarget) {
    if (healInfo.isHoT) return `Applied HoT: +${healInfo.barsToHeal} Bars/Round for ${healInfo.hotRounds} Rounds`;
    return healInfo.actualHealed > 0 ? `Healed +${healInfo.actualHealed} HP` : 'Already at Full Health';
  }
  return healInfo.isHoT
    ? `Heals +${healInfo.barsToHeal} Health Bars/Round for ${healInfo.hotRounds} Rounds`
    : `Restores +${healInfo.barsToHeal} Health Bar Slots (${healInfo.maxHealAmount} HP)`;
}

/** The heal block with its Apply Healing / Apply HoT / Cleanse buttons. */
function castHealHtml(actor, spell, healInfo) {
  return `
        <div class="cog-heal-effect cog-bg-success-tint cog-text-success" style="margin: 8px 0; padding: 8px 10px; border: 1px solid var(--cog-success); border-radius: 4px; font-size: 12px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <i class="fa-solid fa-heart-pulse cog-text-success" style="font-size: 20px;"></i>
            <div style="flex: 1;">
              <div style="font-weight: bold; font-size: 13px;">
                ${escapeAttr(healHeadline(healInfo))}
                ${healInfo.isHoT || healInfo.full || healInfo.readable === false ? '' : `<span class="cog-text-success" style="font-weight: normal; font-size: 11px;">(${escapeAttr(healInfo.formulaText)}: ${escapeAttr(healInfo.barsToHeal)} Health Bar slots)</span>`}
              </div>
              <div class="cog-text-secondary" style="font-size: 11px; margin-top: 2px;">
                Target: <strong>${escapeAttr(healInfo.isSelfTarget ? 'Self only' : targetFilterLabel(healInfo.target))}</strong>${healInfo.isSelfTarget ? ` • Health: <strong>${escapeAttr(healInfo.newHp)} / ${escapeAttr(healInfo.maxHp)} HP</strong> (${escapeAttr(healInfo.newPct)}%)` : ''}
              </div>
              ${healInfo.cleansedDebuffs?.length ? `<div class="cog-text-success" style="font-size: 11px; margin-top: 2px;"><i class="fa-solid fa-sparkles"></i> Cleansed: <strong>[${escapeAttr(healInfo.cleansedDebuffs.map(conditionRefName).join(', '))}]</strong></div>` : ''}
              ${healInfo.debuffsToCleanse?.length && !healInfo.cleansedDebuffs?.length ? `<div class="cog-text-success" style="font-size: 11px; margin-top: 2px;"><i class="fa-solid fa-sparkles"></i> Cures: <strong>[${escapeAttr(healInfo.debuffsToCleanse.map(conditionRefName).join(', '))}]</strong></div>` : ''}
            </div>
          </div>
          <div class="cog-healing-actions" style="margin-top: 8px; display: flex; flex-direction: column; gap: 4px;">
            ${healInfo.readable === false ? '' : !healInfo.isHoT ? `
              <button type="button" class="cog-apply-healing-btn cog-bg-success-fill cog-text-on-fill" data-action="crawlerApplyHealing" data-bars="${escapeAttr(healInfo.barsToHeal)}"${healInfo.full ? ' data-full="true"' : ''} data-target-uuid="${escapeAttr(actor.uuid)}" style="width: 100%; border: 1px solid var(--cog-success-fill); border-radius: 3px; padding: 4px; font-size: 11px; cursor: pointer; font-weight: bold; font-family: var(--font-primary, sans-serif);">
                <i class="fa-solid fa-heart-pulse"></i> ${healInfo.full ? 'Apply Healing (to full)' : `Apply Healing (+${escapeAttr(healInfo.barsToHeal)} Health Bar${healInfo.barsToHeal > 1 ? 's' : ''})`}
              </button>
            ` : `
              <button type="button" class="cog-apply-hot-btn cog-bg-info-fill cog-text-on-fill" data-action="crawlerApplyHoT" data-bars="${escapeAttr(healInfo.barsToHeal)}" data-rounds="${escapeAttr(healInfo.hotRounds)}" data-name="${escapeAttr(spell.name)}" data-target-uuid="${escapeAttr(actor.uuid)}" style="width: 100%; border: 1px solid var(--cog-info-fill); border-radius: 3px; padding: 4px; font-size: 11px; cursor: pointer; font-weight: bold; font-family: var(--font-primary, sans-serif);">
                <i class="fa-solid fa-clock-rotate-left"></i> Apply HoT (+${escapeAttr(healInfo.barsToHeal)} Bars/Round for ${escapeAttr(healInfo.hotRounds)} Rounds)
              </button>
            `}
            ${healInfo.debuffsToCleanse?.map(deb => `
              <button type="button" class="cog-cleanse-debuff-btn cog-bg-success-fill cog-text-on-fill" data-action="crawlerCleanseDebuff" data-debuff-name="${escapeAttr(deb)}" data-target-uuid="${escapeAttr(actor.uuid)}" style="width: 100%; border: 1px solid var(--cog-success-fill); border-radius: 3px; padding: 4px; font-size: 11px; cursor: pointer; font-weight: bold; font-family: var(--font-primary, sans-serif);">
                <i class="fa-solid fa-sparkles"></i> Cleanse [${escapeAttr(conditionRefName(deb))}]
              </button>
            `).join('')}
          </div>
        </div>
      `;
}

/** School line, base damage and description. */
function castTextHtml(spell, sys) {
  let content = '';
  content += schoolLineHtml(spell);
  const base = normalizeBaseDamage(sys.baseDamage);
  const baseText = base.dice ? baseDamageText(sys.baseDamage, sys.stat) : '';
  if (baseText) {
    content += `<div class="cog-text-accent" style="margin-bottom: 6px; font-weight: bold; font-size: 13px;">Base Damage: ${escapeAttr(baseText)}</div>`;
  }

  if (sys.description) {
    content += `<div style="font-size: 12px; line-height: 1.4; margin-bottom: 8px;">${trustedHtml(spell.system.description)}</div>`;
  }
  return content;
}

/** The Roll Spell Damage button with its damage-source preview, when the spell discusses damage. */
function castDamageHtml(actor, spell, dmgData, opts = {}) {
  if (!dmgData.hasDamage) return '';
  const previewHtml = damageSourcesPreviewHtml(actor.getSpellDamageParts(spell, opts),{ wrapperStyle: 'margin: 8px 0 6px 0;' });

  // A cast has no d20 (never a crit); the damage roll inherits the subject recorded when the spell was cast.
  const castContext = buildRollContext({ actor, phase: 'toHit', item: spell, check: 'spell' });
  return `
        <div style="margin-top: 10px; padding-top: 6px; border-top: 1px dashed var(--cog-accent);">
          ${previewHtml}
          <button type="button" class="cog-btn roll-spell-dmg-from-card cog-bg-accent-fill cog-text-on-fill" data-action="crawlerRollSpellDamage" data-spell-id="${escapeAttr(spell.id || spell._id || '')}" data-actor-uuid="${escapeAttr(actor.uuid)}"${castRankDataAttr(opts)}${castOptionDataAttr(opts)}${rollContextDataAttr(castContext)} style="width: 100%; border: 1px solid var(--cog-accent-strong-fill); border-radius: 4px; padding: 6px; font-weight: bold; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; font-family: var(--font-primary, sans-serif); font-size: 12px;">
            <i class="fa-solid fa-burst"></i> Roll Spell Damage (${escapeAttr(dmgData.formula)})
          </button>
        </div>
      `;
}

/** The Roll Spell Attack (or a mob's Declare Attack) button of an attack spell. */
function castAttackHtml(actor, spell, sys, opts = {}) {
  const rank = castRankOf(spell, opts);
  const statKey = (sys.stat || 'int').toLowerCase();
  const statMod = actor.system?.abilities?.[statKey]?.mod ?? 0;
  const label = actor.type === 'mob'
    ? `${attackText('COG.SpellCast.DeclareAttack')} (auto-hit vs Evade DC ${getAttackDifficulty(actor, spell, countedFloorOf(actor, getCurrentFloor()))})`
    : `${attackText('COG.SpellCast.RollAttack')} (1d20 + Rank ${rank} + ${statKey.toUpperCase()} Mod ${statMod >= 0 ? `+${statMod}` : statMod})`;
  return `
        <div style="margin-top: 8px;">
          <button type="button" class="cog-btn roll-spell-attack-from-card cog-bg-info-fill cog-text-on-fill" data-action="crawlerRollSpellAttack" data-spell-id="${escapeAttr(spell.id || spell._id || '')}" data-spell-identifier="${escapeAttr(sys.identifier || '')}" data-actor-uuid="${escapeAttr(actor.uuid)}"${castRankDataAttr(opts)}${castOptionDataAttr(opts)} style="width: 100%; border: 1px solid var(--cog-info-fill); border-radius: 4px; padding: 6px; font-weight: bold; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; font-family: var(--font-primary, sans-serif); font-size: 12px;">
            <i class="fa-solid fa-crosshairs"></i> ${escapeAttr(label)}
          </button>
        </div>
      `;
}

/**
 * The cast card: header, info, effects, buttons, then the contest and condition blocks.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {object} opts the cast options
 * @param {object} cast the cast record (see the file header)
 * @param {string} [summaryHtml] the "What this does" section, read by the async caller (the card builder is synchronous)
 * @param {string} [contestHtml] a non-attack spell's contest block (`contestBlockHtml`), read by the async caller too
 * @returns {{ content: string, contestData: object|null }} `contestData` is read once here and reused by the flags
 */
export function spellCastCard(actor, spell, opts, cast, summaryHtml = '', contestHtml = '') {
  const sys = spell.system || {};
  const spellTags = spell.allTags || getItemAllTags(spell);
  const { cost, auraOnly, healInfo, auraData, nonAuraTempBars, offersAttack } = cast;
  const dmgData = actor.getSpellDamageData(spell, opts);

  let content = castHeaderHtml(spell, sys, cost.isFreeCast, opts.itemRuleBreak === true);
  content += castInfoRowHtml(spell, sys, opts, cast);
  if (nonAuraTempBars) content += tempBarsLineHtml(nonAuraTempBars);
  if (healInfo) content += castHealHtml(actor, spell, healInfo);
  content += castTextHtml(spell, sys);
  content += summaryHtml;
  content += castDamageHtml(actor, spell, dmgData, opts);
  if (offersAttack) content += castAttackHtml(actor, spell, sys, opts);
  if (auraData) content += auraActiveBlockHtml(actor, spell, auraData);

  // Only offer "Place Area of Effect" template button if the spell actually has an area of effect
  if (!auraOnly && offersAreaTemplate(areaSystemAt(spell, castRankOf(spell, opts)), spellTags)) {
    content += areaTemplateButtonHtml(actor, spell, {
      rank: castRankOf(spell, opts),
      idKind: 'spell',
      wrapperStyle: 'margin-top: 10px; padding-top: 6px; border-top: 1px dashed var(--cog-danger);'
    });
  } else if (!auraOnly) {
    content += areaBonusLinesHtml(actor, spell);
  }

  // The hit card carries the contest block of an attack spell (3.47); a non-attack spell's is read before the card (`contestHtml`).
  const contestData = getContestData(actor, spell, opts);
  if (contestData && !offersAttack) {
    content += contestHtml;
  }

  // With a contest, its block inflicts the debuffs on those who lose it
  if (!offersAttack && !contestData) {
    content += spellConditionActionsHtml(actor, spell, cast.conditionTags, {
      isBurstOrArea: cast.isBurstOrArea, conditionRounds: cast.conditionRounds, appliedTargets: cast.appliedConditionTargets
    });
  }

  content += `</div>`;
  return { content, contestData };
}

/** The heal record as a flag holds it: the evaluated `roll` of a rolled heal rides on the message's `rolls`, never in a flag. */
function flaggedHealInfo(healInfo) {
  if (!healInfo) return null;
  if (!('roll' in healInfo)) return healInfo;
  const { roll: _roll, ...rest } = healInfo;
  return rest;
}

/**
 * The message flags of a successful cast.
 * @param {Actor} actor
 * @param {Item} spell
 * @param {object} opts
 * @param {object} cast the cast record
 * @param {object|null} contestData from `spellCastCard`
 * @param {object} [extra] more flags of the cast (an Opposed Spell Check's check record)
 * @returns {object} the `flags` value for `ChatMessage.create`
 */
export function spellCastFlags(actor, spell, opts, cast, contestData, extra = {}) {
  const { cost, cooldownGate, castRange, manaRuleBreak, healInfo, isAura, auraData, offersAttack } = cast;
  const zeroZoneFlags = { ...cast.zeroZoneGate?.flags, ...cast.actionBlockGate?.flags, ...(cast.shapeGate?.ruleBreak ? { ruleBreak: true } : {}) };
  return withFlags({}, {
    isSpellCast: true,
    spellSuccess: true,
    manaCost: cost.manaCost,
    baseManaCost: cost.baseManaCost,
    favoredPenalty: cost.favoredPenalty,
    manaModifiers: cost.manaMods.breakdown,
    ruleBreak: manaRuleBreak || Boolean(cooldownGate.flags.ruleBreak) || castRange.ruleBreak || zeroZoneFlags.ruleBreak === true || opts.itemRuleBreak === true || opts.castOptionRuleBreak === true,
    ...(castRange.flags.rangeRuleBreak ? { rangeRuleBreak: true } : {}),
    ...(castRange.flags.outOfRange ? { outOfRange: castRange.flags.outOfRange } : {}),
    ...(castRange.flags.rangeConfirmed ? { rangeConfirmed: castRange.flags.rangeConfirmed } : {}),
    ...(cooldownGate.flags.cooldownRuleBreak ? { cooldownRuleBreak: true } : {}),
    ...(zeroZoneFlags.zeroZoneRuleBreak ? { zeroZoneRuleBreak: true } : {}),
    ...(zeroZoneFlags.actionBlockRuleBreak ? { actionBlockRuleBreak: true } : {}),
    ...(opts.resolvedCastOption ? { castOption: { id: opts.resolvedCastOption.id, label: castOptionLabel(opts.resolvedCastOption, conditionLabel), ruleBreak: opts.castOptionRuleBreak === true } } : {}),
    isFavored: cost.isFavored,
    freeCast: cost.isFreeCast,
    remainingMana: cost.isFreeCast ? cost.currentMana : cast.newMana,
    isHeal: Boolean(healInfo),
    healInfo: flaggedHealInfo(healInfo),
    isAura: Boolean(isAura),
    auraData: auraData || null,
    originItemName: opts.originItem?.name || null,
    isItemEffect: Boolean(opts.isItemEffect || opts.isConsumable || opts.originItem),
    contest: offersAttack ? null : (contestData || null),
    conditionTags: cast.conditionTags,
    appliedTargets: cast.appliedConditionTargets.map(a => a.id),
    // The GM relay for conditions on targets the caster does not own reads these to trust the card (3.56a).
    conditionSpellId: spell?.id ?? null,
    conditionCasterId: actor?.id ?? null,
    conditionTargetUuids: cast.conditionTargetUuids ?? [],
    ...(cast.buffBlocks?.flags ?? {}),
    ...(offersAttack ? castLinkFlags(actor, spell) : {}),
    ...extra
  }).flags;
}
