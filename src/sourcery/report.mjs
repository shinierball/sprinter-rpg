/**
 * src/sourcery/report.mjs
 * The plain-text import report the window copies to the clipboard (for a bug report). Pure. Ids, kinds, states, reasons,
 * books, file names and counts only: never a document name and never any text.
 */
import { summarizePlan } from './import-plan.mjs';

const BYTES_PER_KB = 1024;
const clean = v => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim();

/**
 * @param {object} plan from `planImport`
 * @param {{ version?: string, date?: string, keptRows?: number }} [meta] `keptRows`: the embedded rows the commit kept from the world's characters
 * @returns {string}
 */
export function buildReport(plan, { version = '', date = new Date().toISOString().slice(0, 10), keptRows = 0 } = {}) {
  const summary = summarizePlan(plan);
  const lines = ['Sourcery import report', `System version: ${clean(version) || 'unknown'}`, `Date: ${clean(date)}`, '', 'Books:'];
  for (const b of summary.books) lines.push(b.by ? `- ${b.id}: provided by ${clean(b.by)}` : b.provided ? `- ${b.id}: ${clean(b.file)}, matched ${b.pct}%${b.differs ? `, ${b.differs} start differently` : ''}` : `- ${b.id}: not provided${b.tablesWaiting ? `, ${b.tablesWaiting} ${b.tablesWaiting === 1 ? 'table' : 'tables'} waiting` : ''}`);
  lines.push('', 'Files not recognised as a rulebook:');
  if (summary.unrecognised.length) for (const f of summary.unrecognised) lines.push(`- ${clean(f.file)} (best match ${f.pct}%)`);
  else lines.push('- none');
  lines.push('', 'Files also matched, not used:');
  if (summary.alsoMatched.length) for (const f of summary.alsoMatched) lines.push(`- ${clean(f.file)} (${clean(f.book)})`);
  else lines.push('- none');
  const t = summary.totals;
  const f = summary.fields;
  lines.push('', `Documents asked: ${t.asked}; get text: ${t.withText}; empty: ${t.empty} (waiting for a book: ${t.waiting}, not found: ${t.notFound}, no recipe: ${t.noRecipe})`,
    `Fields: filled from the book: ${f.fromBook} (verified ${f.verified}, unverified ${f.unverified}); emptied and flagged: ${f.emptiedNow}; still our wording: ${f.keptOurs}; embedded item names from the book: ${f.itemNames}, embedded items kept and flagged: ${f.itemsKept}`);
  if (plan.sources?.length) {
    lines.push(`Fields from other text sources (${plan.sources.map(s => clean(s.id)).join(', ')}): ${f.fromModule} (verified ${f.moduleVerified}, unverified ${f.moduleUnverified}, of those the book's own text would have verified ${f.pdfWouldVerify}); read from both: ${f.mixed}`);
    for (const k of summary.fieldsByKind) if (k.fromModule || k.mixed) lines.push(`- ${clean(k.kind)}: ${k.fromModule} from a source (verified ${k.moduleVerified}, unverified ${k.moduleUnverified}, the book would have verified ${k.pdfWouldVerify}), ${k.mixed} from both`);
    lines.push(`Table cells from other text sources: ${summary.tableCells.fromModule} in ${summary.tableCells.tables} ${summary.tableCells.tables === 1 ? 'table' : 'tables'} (${summary.tableCells.mixed} also read from the book)`);
  }
  lines.push('', 'Entries (id, kind, state, reason, book):');
  for (const e of [...plan.entities, ...plan.tables]) {
    if (e.state === 'complete') continue;
    lines.push([e.id, e.kind, e.state, e.reason ?? '-', e.book ?? '-'].map(clean).join(', '));
  }
  const would = [...plan.entities, ...(plan.characters ?? [])].filter(e => e.pdfWouldVerifyPaths?.length);
  if (would.length) {
    lines.push('', 'Source paths the book would have verified (id, path):');
    for (const e of would) for (const path of e.pdfWouldVerifyPaths) lines.push([e.id, path].map(clean).join(', '));
  }
  if (plan.characters?.length) {
    lines.push('', 'Characters (id, state, reason, book, refs left off):');
    for (const e of plan.characters) lines.push([e.id, e.state, e.reason ?? '-', e.book ?? '-', (e.leftOffRefs ?? []).map(r => r.ref).join(' ') || '-'].map(clean).join(', '));
    if (keptRows > 0) lines.push(`Rows kept from the characters already in the world: ${Number(keptRows)}`);
  }
  if (plan.maps?.length) {
    lines.push('', 'Maps (id, book, state, page, distance, KB):');
    for (const m of plan.maps) lines.push([m.id, m.book, m.state, m.page ?? '-', m.distance ?? '-', m.bytes ? (m.bytes / BYTES_PER_KB).toFixed(1) : '-'].map(clean).join(', '));
  }
  return lines.join('\n');
}
