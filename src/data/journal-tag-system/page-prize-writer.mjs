/**
 * Tag System journal page 19, "The Prize Writer": the GM help page for the Claude-assisted prize drafter. Prices, the
 * models and the key lock's strength are read from the constants the feature runs on, so the page cannot disagree with
 * the window. The page is in the journal only while the Prize Writer is available (see `tagSystemJournalPayload`).
 */
import { escapeAttr } from '../../utils/escape-attr.mjs';
import {
  PRIZE_WRITER_MODELS, ANTHROPIC_PRICES_PER_MTOK, CODE_EXECUTION_PRICE_PER_HOUR, HAIKU_LONG_PROMPT_TOKENS
} from '../../utils/item-from-words/anthropic-constants.mjs';
import { PRIZE_WRITER_KDF_ITERATIONS } from '../../utils/item-from-words/prize-writer-key-lock.mjs';

const money = (amount) => `US$${amount}`;
const count = (n) => n.toLocaleString('en-US');

/** One table row per offered model, prices per million tokens. */
function priceRows() {
  return PRIZE_WRITER_MODELS.map(({ id, label }) => {
    const p = ANTHROPIC_PRICES_PER_MTOK[id];
    return `<tr><td>${escapeAttr(label)}</td><td>${escapeAttr(money(p.input))}</td><td>${escapeAttr(money(p.output))}</td><td>${escapeAttr(money(p.cacheWrite))}</td><td>${escapeAttr(money(p.cacheRead))}</td></tr>`;
  }).join('\n      ');
}

/** The sentence on the model that has a higher price for a long prompt, or '' when none does. */
function longPromptNote() {
  const entry = PRIZE_WRITER_MODELS.find(({ id }) => ANTHROPIC_PRICES_PER_MTOK[id].longPrompt);
  if (!entry) return '';
  const p = ANTHROPIC_PRICES_PER_MTOK[entry.id].longPrompt;
  return `<p>${escapeAttr(entry.label)} costs more per token when one request's prompt is longer than ${escapeAttr(count(HAIKU_LONG_PROMPT_TOKENS))} tokens (${escapeAttr(money(p.input))} in, ${escapeAttr(money(p.output))} out, ${escapeAttr(money(p.cacheWrite))} cache write, ${escapeAttr(money(p.cacheRead))} cache read). The estimate applies this.</p>`;
}

export const PRIZE_WRITER_PAGE = {
  name: "19. The Prize Writer",
  type: "text",
  title: { show: true, level: 1 },
  text: {
    format: 1,
    content: `
<div class="cog-journal-page">
  <h2>The Prize Writer</h2>
  <p>
    The Prize Writer drafts prizes from a description in your own words: an achievement, the loot boxes it pays out, and the items, weapons, buffs and debuffs inside them. Claude writes the draft as a <em>bundle</em>. You review the bundle, and nothing exists in your world until you press <strong>Create</strong>. It is for Game Masters only, and it spends your own Anthropic account's money, not the system's.
  </p>

  <h3>Where the Buttons Are</h3>
  <ul>
    <li><strong>Write with Claude</strong> in the item setup window's first page (the one that asks what you are making), and in the controls row of the Achievement Manager's Library, beside New. Both open the Prize Writer window.</li>
    <li>In the window: the <strong>key strip</strong> (add, unlock, lock or forget your key), the <strong>skill strip</strong> (the install state, and the download buttons), the <strong>What to write</strong> box, the <strong>Model</strong> and <strong>Effort</strong> choices, <strong>Open a bundle</strong>, and <strong>Write</strong> and <strong>Stop</strong> at the bottom. After a run the usage line shows what it used.</li>
    <li>Nothing is sent until you press Write. Stop cancels a run in progress.</li>
  </ul>

  <h3>What Is Sent to Anthropic</h3>
  <p>When you press Write, this browser sends requests straight to Anthropic's API. They go to the Anthropic workspace your key belongs to. They contain:</p>
  <ul>
    <li>Your words, and a short fixed set of instructions.</li>
    <li>A <strong>skill</strong>: a folder of instruction and reference files, generated in your browser from this world's own lists (tier names, box row kinds, field names, tag namespaces and the reference text this system ships), with one original example bundle. Your world's homebrew tiers, row kinds and namespaces are in it. The skill is uploaded to your workspace on the first Write, and again when the world's lists change. Its name ends in eight characters computed from your world's id, never from its title.</li>
    <li>The answers to the model's look-ups. While it works, Claude can ask the game for existing documents or tags that match a few words. The answer holds only each match's <strong>name, identifier and type</strong> for documents, and the <strong>id and label</strong> for tags.</li>
    <li>Your API key, as the request's credential, to Anthropic only.</li>
  </ul>
  <p>The requests never contain a document's description or any other rich text, journal pages, chat messages, actor data, your world's title, or rulebook data kept outside the public system. Claude has no way to write to your world: it sends back a bundle as text, and your browser checks it with the same checker every creator uses.</p>
  <p>What Anthropic keeps, as far as this system knows: the skill stays in your Anthropic workspace until you delete it, and any key of that workspace can read, use and delete it. The code-execution container the run uses keeps its data for up to 30 days. Neither skills nor code execution are eligible for Anthropic's zero data retention. Read Anthropic's own terms for how it treats what you send.</p>

  <h3>Your API Key</h3>
  <ul>
    <li>It is <strong>your own Anthropic API key</strong>. Use a key from its own workspace with a spend limit: a leaked key spends money, and it can also read or delete that workspace's skills.</li>
    <li>Press <strong>Add key</strong>. Paste the key. With <em>Remember on this browser</em> ticked, give a passphrase: the key is stored encrypted under it, in this browser only. The system keeps no copy of the passphrase and nothing in the world; the stored lock is not sent to your players. Without it the key is held in memory and forgotten when you reload.</li>
    <li>The lock derives an encryption key from your passphrase (PBKDF2-SHA-256, ${escapeAttr(count(PRIZE_WRITER_KDF_ITERATIONS))} rounds) and encrypts the API key with AES-GCM. After a reload the key shows as locked, with a masked hint such as <code>sk-ant-...4f2a</code>; <strong>Unlock</strong> asks for the passphrase once. <strong>Lock now</strong> locks it again without forgetting it. <strong>Forget key</strong> deletes the stored key and its lock. A forgotten passphrase cannot be recovered: Forget the key and add it again.</li>
    <li>A page served over plain <code>http://</code> to a LAN address is not a secure context, so the browser cannot lock a key there. The dialog says so, and the key stays in memory for the session.</li>
  </ul>
  <div class="cog-journal-callout cog-journal-callout-warning">
    <strong>What the lock does not do:</strong> It protects a copy of this browser's stored data, such as a profile backup or a leaked settings export, from giving the key away. It does not protect the key while it is unlocked. The request is made from this page, so the key is in the page's memory during each call, and any script running in the page (the game itself, every enabled module) can reach it. It also does not protect against someone using your computer while you are unlocked. Lock now when you step away, and use only modules you trust. If you want no key in Foundry at all, use the Claude Code route below.
  </div>

  <h3>What a Run Costs</h3>
  <p>Each Write is billed to your Anthropic account at its normal rates for the model you choose. The usage line after a run, such as <em>12,340 tokens in (9,800 cached), 3,120 out: about US$0.09</em>, is an <strong>estimate</strong>: your token counts times the prices built into this system. It is not a bill, and it may differ from what Anthropic charges. The Anthropic Console is the record.</p>
  <p>Prices the estimate uses, in US dollars per million tokens:</p>
  <table class="cog-journal-table">
    <thead><tr><th>Model</th><th>Input</th><th>Output</th><th>Cache write</th><th>Cache read</th></tr></thead>
    <tbody>
      ${priceRows()}
    </tbody>
  </table>
  ${longPromptNote()}
  <p>Code execution, which lets Claude read the skill's files, also uses container hours: about ${escapeAttr(money(CODE_EXECUTION_PRICE_PER_HOUR))} an hour after your organization's free hours each month, and not added to the usage line. <strong>Effort</strong> sets how long the model thinks: lower is cheaper and faster, higher is slower. A larger or cheaper model changes the price most. The system sets no spending cap, and one run is limited to a fixed number of steps.</p>

  <h3>Installing the Skill by Hand</h3>
  <p>The first Write uploads the skill for you. Anthropic's skills service may refuse an upload that comes from a web page; if your browser blocks it, the window says so and shows a manual install:</p>
  <ol>
    <li>Press <strong>Download skill for upload</strong>. It saves a zip named <code>prize-writer-</code> and eight characters.</li>
    <li>Unzip it. It holds one folder with <code>SKILL.md</code> at its top.</li>
    <li>Upload that folder to your Anthropic workspace yourself: through the Console's Skills page if it offers an upload, or with Anthropic's <code>ant</code> command line tool (<code>ant apply</code> on the unzipped folder), which records the new skill's id.</li>
    <li>Paste the skill id into the <strong>Skill id</strong> box and press <strong>Use this skill</strong>.</li>
    <li>Press <strong>Write</strong> again.</li>
  </ol>
  <p>A skill named by hand is used exactly as uploaded: the system never updates it, so it will not follow later changes to your world's lists. Upload a new zip and paste its id when you want it refreshed.</p>

  <h3>The Claude Code Route</h3>
  <p>If you use Claude Code, it can write the bundle with no API key in Foundry; Claude Code's own sign-in pays.</p>
  <ol>
    <li>Press <strong>Download for Claude Code</strong>. It saves <code>prize-writer.zip</code>.</li>
    <li>Unzip it into <code>~/.claude/skills/</code> (every session), or into <code>.claude/skills/</code> inside one project folder. You should end up with <code>prize-writer/SKILL.md</code>.</li>
    <li>Start Claude Code and describe what you want. The skill tells it to write <code>prize-bundle.json</code> in its working folder.</li>
    <li>In Foundry open the Prize Writer, press <strong>Open a bundle</strong> and choose the file, or drop the file on the window.</li>
  </ol>
  <p>This zip also carries snapshot lists of your world's documents (identifier, name and type, no descriptions) and tags, so Claude Code can look names up. They stay on your computer, but whatever Claude Code reads in a session is sent to Anthropic through Claude Code. The lists are as old as the download: a name changed since may show as an unresolved reference in the review, and you can pick the real entry there.</p>

  <h3>Reviewing a Bundle</h3>
  <p>A bundle, whether it came from Write or from a file, opens in the review window before anything is made. A file is treated as untrusted data: it is parsed and checked like Claude's own reply.</p>
  <ul>
    <li>Each document has its own section: its type and name, a plain summary of what it does, references that could not be matched, warnings, and fields the checker dropped. A bundle summary and anything Claude could not express are at the top.</li>
    <li>An unresolved reference lists the real entries to pick, or can be left as a note. Until then it is left out of the document.</li>
    <li>Tick <strong>Leave out</strong> on a document you do not want. The others are rechecked, and anything that pointed at it becomes unresolved.</li>
    <li>Findings are information, never a block. Following the permissive rule used everywhere in this system, a prize above its tier or an unfinished document shows a finding and Create still works. You decide what your table allows.</li>
    <li><strong>Create</strong> makes the documents in dependency order (effects, then items and boxes, then the achievement) into one new Item folder, marked as written with AI by default, and opens the first sheet. Nothing is posted to chat. If one fails part-way, the ones already made stay, and a notice names the rest; you can delete the folder.</li>
  </ul>
  <p>The names and wording Claude writes are original text for your game. Check them like any other draft before you use them at the table.</p>
</div>`
  }
};
