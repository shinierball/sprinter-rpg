/**
 * Page 0's blocks for mobs and NPCs: the Difficulty tiles a mob's crawlers roll against (core p. 81), attack rows that
 * declare for a mob and roll for an NPC, a spell list, and what a mob announced this round. Each builder returns the
 * `pageZero` keys its block fills, or null when it has nothing to draw.
 */
import { declaredByView } from '../../documents/combat/incoming-attacks.mjs';
import { declaresAttacks } from '../../utils/combat/declared-attacks.mjs';
import { actionHudText } from '../../utils/ui/action-hud-text.mjs';
import { activeCombatFor, combatantActor } from '../../documents/combat/combatants.mjs';
import { reactionReadout } from '../../utils/reactions/reactions.mjs';
import { langText } from '../../utils/lang-text.mjs';

const levelOf = (actor) => Number(actor?.system?.details?.level) || 1;

/**
 * A mob's identity sub line: creature type, tier ("Regular Mob" or the boss tier) and level. Null for any other type, which
 * keeps the race and class line.
 * @returns {{ sub: string, link: null }|null}
 */
export function mobIdentity(actor, context) {
  if (actor.type !== 'mob') return null;
  const tier = (context.mobBossTiers ?? []).find((entry) => entry.selected)?.label;
  return { sub: [actor.system?.details?.creatureType, tier, `Level ${levelOf(actor)}`].filter(Boolean).join(' · '), link: null };
}

/** One Difficulty tile: the shifted number, with the stat block and the reasons for the shift in its tooltip. */
function difficultyTile(key, label, readout, floorReadout = '') {
  const reasons = readout?.shifted ? `Stat block ${readout.base}; ${readout.title}` : '';
  // `floorReadout` ("Floor 3 + 2 (AI)") is filled for the GM only (10.101b)
  return { key, label, value: Number(readout?.dc) || 0, tip: [reasons, floorReadout].filter(Boolean).join('; ') };
}

/** Evade DC and Surprise DC as read-only tiles (a mob never rolls; its crawlers roll against these). */
export function mobDifficultiesBlock(context) {
  return {
    mobDifficulties: {
      tiles: [
        difficultyTile('evade', 'Evade DC', context.mobEvade, context.mobFloorReadout),
        difficultyTile('surprise', 'Surprise DC', context.mobSurprise, context.mobFloorReadout)
      ]
    }
  };
}

/**
 * The attack rows with the one thing a mob changes: its attack declares (hits automatically, Step 1, core p. 81) instead
 * of rolling to hit and damage. `block` is the generic attacks block built from the sheet's own attack list.
 */
export function declaringAttackRows(actor, block) {
  const declares = declaresAttacks(actor);
  return {
    attacks: block.attacks.map((row) => ({
      ...row,
      declares,
      declareLabel: actionHudText('COG.ActionHud.Declare'),
      declareTip: declares ? actionHudText('COG.ActionHud.DeclareTip', { name: row.name }) : ''
    }))
  };
}

/** The spell list a mob or NPC casts from (it has no hot bar): Cast, and Declare or Attack and Damage where the spell has them. */
export function spellsBlock(actor, context) {
  const spells = context.spells ?? [];
  if (!spells.length) return null;
  const declares = declaresAttacks(actor);
  const rows = spells.map((spell) => ({
    id: spell.id,
    name: spell.name,
    detail: `${Number(spell.system?.manaCost) || 0} MP${spell.roleLabel ? ` · ${spell.roleLabel}` : ''}`,
    isAttack: Boolean(spell.isAttack),
    declares: declares && Boolean(spell.isAttack),
    attackLabel: declares ? actionHudText('COG.ActionHud.Declare') : 'Atk',
    attackTip: spell.isAttack ? (spell.attackTooltip ?? '') : '',
    hasDamage: Boolean(spell.hasDamage) && !(declares && spell.isAttack),
    damageTip: spell.hasDamage ? `Roll Damage (${spell.damageFormula})` : ''
  }));
  return {
    spells: {
      title: actionHudText('COG.ActionHud.Spells', { count: rows.length }),
      castLabel: actionHudText('COG.ActionHud.Cast'),
      rows
    }
  };
}

/** What this mob announced this round, each target with its standing; null when it announced nothing. Read-only: Step 3 is the tracker's. */
export function declaredBlock(actor) {
  const view = declaredByView(actor);
  if (!view?.rows.length) return null;
  return {
    declared: {
      title: `Declared this round (${view.rows.length})`,
      resolvedLabel: 'Resolved',
      rows: view.rows
    }
  };
}

/** A boss's budget as the round strip's hint (1 Action per crawler, at least 2); empty for any other actor. */
export function bossBudgetHint(actor, context) {
  if (actor.type !== 'mob' || !actor.system?.isBoss) return '';
  const count = Number(context.mobBossActionBudget) || 0;
  return count ? `Boss: ${count} Actions` : '';
}

const reactionText = langText({ 'COG.Reactions.Title': 'Reactions' });

/** The crawlers a mob or NPC faces: those in its active combat, else the crawler tokens of the scene it stands in. */
function crawlersPresentFor(actor) {
  const combat = activeCombatFor(actor) ? globalThis.game?.combat : null;
  const found = combat
    ? Array.from(combat.combatants?.values?.() ?? combat.combatants ?? []).map(combatantActor)
    : Array.from(globalThis.canvas?.scene?.tokens ?? []).map((token) => token.actor);
  return [...new Set(found.filter((other) => other?.type === 'crawler'))];
}

/**
 * The GM's Reactions readout for a mob or NPC: one row per crawler present that it reacts to or that reacts to it, with the
 * reactions as chips and a crawler's Notoriety beside its name. Null for a player or when nothing matches.
 * @returns {{ reactions: { title: string, rows: object[] } }|null}
 */
export function reactionsBlock(actor) {
  if (globalThis.game?.user?.isGM !== true) return null;
  const rows = reactionReadout(actor, crawlersPresentFor(actor));
  return rows.length ? { reactions: { title: reactionText('COG.Reactions.Title'), rows } } : null;
}
