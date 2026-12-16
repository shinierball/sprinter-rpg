/**
 * src/apps/hub/fight-dialog.mjs
 * The Fights tab's "Run" dialog (10.78e): the rolled groups with their counts and a side select each. It reads the plan
 * `previewScenario` made and returns the sides the GM chose; the same plan is then placed, so the counts shown are the counts placed.
 */
import { SCENARIO_SIDES } from '../../data/hub/states.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';

/** The select's field name for a group (a group id is typed text, so it is never put in a name). */
const fieldOf = (index) => `side${Number(index)}`;

/**
 * @param {{ plan: { groups: object[], warnings: string[] }, partySize: number, scenario: { name: string } }} preview
 * @param {(uuid: string) => string} nameOf an actor's name by uuid
 * @returns {string} the dialog's HTML; every typed text escaped
 */
export function fightDialogHtml(preview, nameOf) {
  const rows = preview.plan.groups.map((group, index) => {
    const label = group.members.map((m) => `${escapeAttr(nameOf(m.uuid))} x${Number(m.count)}`).join(', ');
    const options = SCENARIO_SIDES.map((id) => `<option value="${escapeAttr(id)}"${id === group.side ? ' selected' : ''}>${escapeAttr(localiseKey(`COG.Hub.Fight.Side.${id}`))}</option>`).join('');
    const approach = group.approach ? `<p class="cog-hub-approach">${escapeAttr(group.approach)}</p>` : '';
    return `<label class="cog-hub-field"><span>${label}</span> <select name="${fieldOf(index)}">${options}</select></label>${approach}`;
  }).join('');
  const warnings = preview.plan.warnings.length
    ? `<p class="cog-label-hint">${escapeAttr(localiseKey('COG.Hub.Fight.Warnings'))}: ${preview.plan.warnings.map(escapeAttr).join('; ')}</p>`
    : '';
  return `<p>${escapeAttr(localiseKey('COG.Hub.Fight.RunHint', { size: preview.partySize }))}</p>${rows}${warnings}`;
}

/**
 * Ask the GM which side each group stands on.
 * @returns {Promise<Record<string, string>|null>} group id to side; null when the GM closed the dialog
 */
export async function askFightSides(preview, nameOf) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.prompt !== 'function') return null;
  const groups = preview.plan.groups;
  const chosen = await DialogV2.prompt({
    window: { title: localiseKey('COG.Hub.Fight.RunTitle', { name: String(preview.scenario.name ?? '') }) },
    content: fightDialogHtml(preview, nameOf),
    ok: {
      label: localiseKey('COG.Hub.Fight.Run'),
      callback: (event, button) => Object.fromEntries(groups.map((g, i) => [g.id, String(button.form?.elements?.[fieldOf(i)]?.value || g.side)]))
    },
    rejectClose: false
  });
  return chosen && typeof chosen === 'object' ? chosen : null;
}
