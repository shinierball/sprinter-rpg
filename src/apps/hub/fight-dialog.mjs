/**
 * src/apps/hub/fight-dialog.mjs
 * The Fights tab's "Run" dialog (10.78e, 10.95 D4): the plan at a chosen difficulty with a side select each group. It reads the plan
 * `previewScenario` made and returns the sides the GM chose; the same plan is then placed, so the counts shown are the counts placed.
 */
import { SCENARIO_SIDES } from '../../data/hub/states.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';
import { WARN_NOTE, WARN_SKIPPED } from '../../utils/hub/scenario-scale.mjs';
import { bandOptions } from '../../utils/hub/band-options.mjs';
import { imbalanceFightHint } from '../../utils/imbalance/fight-hint.mjs';

/** The select's field name for a group (a group id is typed text, so it is never put in a name). */
const fieldOf = (index) => `side${Number(index)}`;

/**
 * One group's row: its label and side select, then its approach line and any note. Shared by both dialogs.
 * @param {{ side: string, approach?: string }} group
 * @param {number} index the group's place in the plan (the select's name)
 * @param {string} label the row's label, already escaped
 * @param {string} [notes] extra lines under the row, already escaped HTML
 */
function groupRowHtml(group, index, label, notes = '') {
  const options = SCENARIO_SIDES.map((id) => `<option value="${escapeAttr(id)}"${id === group.side ? ' selected' : ''}>${escapeAttr(localiseKey(`COG.Hub.Fight.Side.${id}`))}</option>`).join('');
  const approach = group.approach ? `<p class="cog-hub-approach">${escapeAttr(group.approach)}</p>` : '';
  return `<label class="cog-hub-field"><span>${label}</span> <select name="${fieldOf(index)}">${options}</select></label>${approach}${notes}`;
}

/** The select's field name for the band. */
const BAND_FIELD = 'band';

/** The texts of a plan's warnings of one kind. */
const warningTexts = (plan, kind) => (plan.warnings ?? []).filter((w) => w.kind === kind).map((w) => w.text);

/**
 * What the run dialog shows for a plan at a band, every label built here (Principle 5), none escaped yet.
 * @param {{ partySize: number, names: Map<string, string> }} preview a `previewScenario` result
 * @param {{ groups: object[], warnings: string[] }} plan
 * @param {string} band the band the select shows
 * @param {(key: string, data?: object) => string} [t]
 */
export function fightRunContext(preview, plan, band, t = localiseKey) {
  const bandName = (id) => t(`COG.CombatSim.Band.${id}`);
  const nameOf = (uuid) => preview.names?.get(uuid) ?? uuid;
  const groups = plan.groups.map((group, index) => {
    const placeable = group.kind !== 'trap' && group.kind !== 'item';
    const name = group.label || nameOf(group.members[0]?.uuid);
    const label = group.kind === 'trap' ? t('COG.Hub.Fight.TrapRow', { name })
      : group.kind === 'item' ? t('COG.Hub.Fight.ItemRow', { name })
        : group.members.map((m) => `${nameOf(m.uuid)} x${Number(m.count)}`).join(', ');
    const scale = group.scale ?? {};
    const notes = [];
    if (placeable && scale.mode === 'asWritten') notes.push(t('COG.Hub.Fight.AsWritten'));
    else if (placeable && scale.from && scale.to) notes.push(scale.from === scale.to && !scale.clamped ? '' : t('COG.Hub.Fight.Scaled', { from: bandName(scale.from), to: bandName(scale.to) }));
    if (scale.clamped) notes.push(t('COG.Hub.Fight.Clamped', { to: bandName(scale.to) }));
    if (group.present) notes.push(t('COG.Hub.Fight.TrapThere'));
    return { index, placeable, side: group.side, label, approach: group.approach ?? '', notes: notes.filter(Boolean) };
  });
  return {
    hint: t('COG.Hub.Fight.RunHint', { size: preview.partySize }),
    imbalanceHint: imbalanceFightHint(),
    bandLabel: t('COG.Hub.Fight.Band'),
    bandOptions: bandOptions(preview.partySize, band, t).map((o) => ({ id: o.value, selected: o.selected, label: o.label })),
    groups,
    // Only a group that was left out is "Not placed"; a held group's row already says "Held at ..." (10.95i2)
    warningsLabel: t('COG.Hub.Fight.Warnings'),
    warnings: warningTexts(plan, WARN_SKIPPED),
    notesLabel: t('COG.Hub.Fight.Notes'),
    notes: warningTexts(plan, WARN_NOTE)
  };
}

/** The `[data-fight-groups]` block's inner HTML: the group rows, then the groups left out, then the plan's notes. */
function fightGroupsHtml(context) {
  const rows = context.groups.map((g) => {
    const notes = g.notes.map((n) => `<p class="cog-label-hint">${escapeAttr(n)}</p>`).join('');
    if (g.placeable) return groupRowHtml({ side: g.side, approach: g.approach }, g.index, escapeAttr(g.label), notes);
    return `<p class="cog-hub-field"><span>${escapeAttr(g.label)}</span></p>${notes}`;
  }).join('');
  const line = (label, texts) => (texts.length ? `<p class="cog-label-hint">${escapeAttr(label)}: ${texts.map(escapeAttr).join('; ')}</p>` : '');
  return `${rows}${line(context.warningsLabel, context.warnings)}${line(context.notesLabel, context.notes)}`;
}

/**
 * @param {object} preview a `previewScenario` result
 * @param {{ groups: object[], warnings: string[] }} plan the plan to draw
 * @param {string} band the band the select shows
 * @returns {string} the run dialog's HTML; every typed text escaped
 */
export function fightRunHtml(preview, plan, band) {
  const context = fightRunContext(preview, plan, band);
  const options = context.bandOptions.map((o) => `<option value="${escapeAttr(o.id)}"${o.selected ? ' selected' : ''}>${escapeAttr(o.label)}</option>`).join('');
  return `<div class="cog-hub-run-head"><span>${escapeAttr(context.hint)}</span> <label class="cog-hub-field"><span>${escapeAttr(context.bandLabel)}</span> <select name="${BAND_FIELD}">${options}</select></label></div>${context.imbalanceHint ? `<p class="cog-label-hint">${escapeAttr(context.imbalanceHint)}</p>` : ''}<div data-fight-groups>${fightGroupsHtml(context)}</div>`;
}

/**
 * The run dialog (10.95 D4): the difficulty, the scaled groups and a side each. Changing the difficulty redraws the groups from
 * `preview.replan`, so the plan the GM last saw is the plan returned and then placed.
 * @param {object} preview a `previewScenario` result
 * @returns {Promise<{ band: string, plan: object, sides: Record<string, string> }|null>} null when the GM closed the dialog
 */
export async function askFightRun(preview, { t = localiseKey } = {}) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.prompt !== 'function') return null;
  let band = preview.band;
  let plan = preview.plan;
  const redraw = (root, chosen) => {
    band = chosen;
    plan = preview.replan(chosen);
    const block = root.querySelector('[data-fight-groups]');
    if (block) block.innerHTML = fightGroupsHtml(fightRunContext(preview, plan, band, t));
  };
  const chosen = await DialogV2.prompt({
    window: { title: t('COG.Hub.Fight.RunTitle', { name: String(preview.scenario.name ?? '') }) },
    content: fightRunHtml(preview, plan, band),
    render: (event, dialog) => {
      const root = dialog?.element ?? event?.target?.element;
      const select = root?.querySelector?.(`select[name="${BAND_FIELD}"]`);
      select?.addEventListener('change', () => redraw(root, String(select.value || band)));
    },
    ok: {
      label: t('COG.Hub.Fight.Run'),
      callback: (event, button) => ({
        band,
        plan,
        sides: Object.fromEntries(plan.groups.map((g, i) => [g.id, String(button.form?.elements?.[fieldOf(i)]?.value || g.side)]))
      })
    },
    rejectClose: false
  });
  return chosen && typeof chosen === 'object' ? chosen : null;
}
