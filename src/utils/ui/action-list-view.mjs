/**
 * The action HUD's attack, skill and spell rows for any actor. Pure apart from the actor's own getters.
 */
import { isWeaponGear } from '../gear/wield-mode.mjs';
import { attackDamageDisplay } from '../damage/damage-parts.mjs';
import { isPassiveSkill, isAttackSkill, spellRole, spellRoleLabel } from '../tag/tag-mechanics.mjs';
import { offersSpellAttack } from '../attack/spell-cast-link.mjs';
import { attackText } from '../attack/attack-text.mjs';
import { actionHudText } from './action-hud-text.mjs';
import { declaresAttacks } from '../combat/declared-attacks.mjs';

const byName = (a, b) => a.name.localeCompare(b.name);
const declareTitle = (declares, name) => (declares ? actionHudText('COG.ActionHud.DeclareTip', { name }) : '');
const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

/** The Attacks and Active Skills rows, in name order. Attack Skills that attack on their own are attacks. */
function attackAndSkillRows(actor, declares) {
  const attacks = [];
  const skills = [];
  const synthesized = typeof actor?.getSynthesizedAttacks === 'function' ? actor.getSynthesizedAttacks() : [];
  const skillAttackIds = new Set(synthesized.filter((a) => a.isSkillAttack).map((a) => a.id));

  for (const item of Array.from(actor?.items ?? [])) {
    const isAttack = item.type === 'attack' && item.system?.equipped !== false;
    const isWeapon = item.type === 'gear' && item.system?.equipped && isWeaponGear(item);
    if (isAttack || isWeapon || skillAttackIds.has(item.id)) {
      attacks.push({
        id: item.id,
        name: item.name,
        img: item.img || 'icons/svg/sword.svg',
        formula: attackDamageDisplay(item, actor).trim(),
        declares,
        declareTitle: declareTitle(declares, item.name),
        item
      });
    } else if (item.type === 'skill') {
      if (isPassiveSkill(item)) continue;
      const rank = item.system?.modifiedRank ?? item.system?.rank ?? 1;
      const stat = (item.system?.stat || 'str').toLowerCase();
      const statMod = actor?.system?.abilities?.[stat]?.mod ?? 0;
      const totalSkill = rank + statMod;
      const dmgData = typeof actor?.getSkillDamageData === 'function' ? actor.getSkillDamageData(item) : { hasDamage: false };
      let skillIsAttack;
      if (item.system?.isAttack === true) skillIsAttack = true;
      else if (item.system?.isAttack === false) skillIsAttack = false;
      else skillIsAttack = isAttackSkill(item) || dmgData.hasDamage;
      skills.push({
        id: item.id,
        name: item.name,
        img: item.img || 'icons/svg/aura.svg',
        rank,
        stat: stat.toUpperCase(),
        statMod,
        statModStr: signed(statMod),
        totalSkill,
        totalSkillStr: signed(totalSkill),
        hasDamage: dmgData.hasDamage,
        damageFormula: dmgData.formulaWithStat || '',
        isAttack: skillIsAttack,
        declares: declares && skillIsAttack,
        declareTitle: declareTitle(declares && skillIsAttack, item.name),
        item
      });
    }
  }
  return { attacks: attacks.sort(byName), skills: skills.sort(byName) };
}

/** A spell's row: cost, role, and the formula tooltips of its Atk and Dmg buttons. */
function spellRow(actor, item, declares) {
  const dmg = typeof actor?.getSpellDamageData === 'function' ? actor.getSpellDamageData(item) : null;
  const hasDamage = Boolean(dmg?.hasDamage);
  const isAttackSpell = offersSpellAttack(item);
  const role = spellRole(item);
  return {
    id: item.id,
    name: item.name,
    img: item.img || 'icons/svg/book.svg',
    manaCost: item.system?.manaCost ?? 0,
    roleLabel: role === 'none' ? '' : spellRoleLabel(role),
    isAttackSpell,
    hasDamage,
    damageTitle: hasDamage ? attackText('COG.SpellCast.HudDamage', { name: item.name, formula: dmg.formulaWithStat || dmg.formula }) : '',
    attackTitle: isAttackSpell
      ? attackText('COG.SpellCast.HudAttack', { name: item.name, rank: item.system?.rank ?? 0, stat: String(item.system?.stat || 'int').toUpperCase() })
      : '',
    declares: declares && isAttackSpell
  };
}

/**
 * @param {Actor} actor
 * @returns {{ attackMode: 'declare'|'roll', attacks: object[], skills: object[], spells: object[]|null }}
 *   `spells` is null for an actor with a hotlist: it casts from the hotbar. `declares` is true on a row that declares
 *   instead of rolling to hit, so it has one Declare button and no Dmg button.
 */
export function actionListView(actor) {
  const declares = declaresAttacks(actor);
  const { attacks, skills } = attackAndSkillRows(actor, declares);
  const hasHotlist = actor?.system?.hotlist != null && typeof actor.system.hotlist === 'object';
  const spells = hasHotlist
    ? null
    : Array.from(actor?.items ?? []).filter((i) => i.type === 'spell').map((i) => spellRow(actor, i, declares)).sort(byName);
  return { attackMode: declares ? 'declare' : 'roll', attacks, skills, spells };
}
