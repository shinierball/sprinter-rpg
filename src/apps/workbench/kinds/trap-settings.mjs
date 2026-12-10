/**
 * src/apps/workbench/kinds/trap-settings.mjs
 * The trap strip's "Who makes it" lines for the three Rank settings (10.60 section 6.2.3, Question 4827 (a)): for each setting on the
 * draft, the Rank it takes and the crawler's. A readout only: nothing is asked at Create and nothing is stamped, so a setting beyond
 * the crawler's Rank is left to the GM (Directive 2).
 */
import { localiseKey as t } from '../../../utils/lang-text.mjs';
import { humanizeId } from '../../../utils/item-describer/shared.mjs';
import { TRAP_RANK_SETTINGS } from '../../../data/rules/trap-rules.mjs';

/** The settings in the order the strip lists them: the id, the draft's reading of it and the words for it. */
const SETTINGS = Object.freeze([
  { id: 'splash', rule: TRAP_RANK_SETTINGS.splash, on: (trap) => Math.trunc(Number(trap?.splash)) > 0, words: (trap) => t('COG.Workbench.Trap.Setting.Splash', { feet: Math.trunc(Number(trap.splash)) }) },
  { id: 'targeted', rule: TRAP_RANK_SETTINGS.targeted, on: (trap) => trap?.targeted === true, words: () => t('COG.Workbench.Trap.Setting.Targeted') },
  { id: 'd10', rule: TRAP_RANK_SETTINGS.d10, on: (trap) => Number(trap?.effects?.dieFaces) === TRAP_RANK_SETTINGS.d10.faces, words: () => t('COG.Workbench.Trap.Setting.D10') }
]);

/**
 * @param {object} trap the draft's `system.trap`
 * @param {{ name: string }|null} crawler the viewer's crawler, or null
 * @param {Record<string, number>} ranks `trapSkillRanks(crawler)`
 * @param {Array<{ name?: string, system?: { identifier?: string } }>} skills the world's Skills, for the names a Skill goes by
 * @returns {Array<{ id: string, text: string }>} one line per setting the draft has
 */
export function trapSettingLines(trap, crawler, ranks, skills) {
  const nameOf = (identifier) => String(skills?.find((skill) => skill?.system?.identifier === identifier)?.name ?? '') || humanizeId(identifier);
  return SETTINGS.filter((setting) => setting.on(trap ?? {})).map((setting) => {
    const needs = setting.rule.skills.map(({ identifier, rank }) => t('COG.Workbench.Trap.Setting.Needs', { skill: nameOf(identifier), rank }));
    const needsText = needs.reduce((a, b) => t('COG.Workbench.Trap.Setting.Either', { a, b }));
    const label = setting.words(trap);
    const name = String(crawler?.name ?? '');
    if (!crawler) return { id: setting.id, text: t('COG.Workbench.Trap.Setting.NoCrawler', { setting: label, needs: needsText }) };
    const met = setting.rule.skills.find(({ identifier, rank }) => (ranks?.[identifier] ?? 0) >= rank);
    if (met) return { id: setting.id, text: t('COG.Workbench.Trap.Setting.Met', { name, skill: nameOf(met.identifier), rank: ranks[met.identifier], setting: label }) };
    const has = setting.rule.skills.filter(({ identifier }) => ranks?.[identifier] > 0)
      .map(({ identifier }) => t('COG.Workbench.Trap.Setting.HasRank', { skill: nameOf(identifier), rank: ranks[identifier] }));
    return { id: setting.id, text: t('COG.Workbench.Trap.Setting.Short', { setting: label, needs: needsText, name, has: has.length ? has.join(', ') : t('COG.Workbench.Trap.Setting.HasNone') }) };
  });
}
