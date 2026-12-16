/**
 * src/sourcery/attack-head.mjs
 * The head of a stat block's attack paragraph, clause by clause, and the text after it. Pure. One reader for the authoring
 * tool (`scripts/sourcery/stat-blocks.mjs`, which builds the attack from the clauses) and for the importer (which keeps the text
 * after the head, as printed).
 *
 * The head is the text after the paragraph's label, read from its start: the to-hit (`<n>+F to hit`, or `None` where none is
 * rolled), the damage (`<dice>[+k] <Type>` or `No damage`), then any of a range, `sight range`, an area (`<n>ft Cone|Line|Burst|Blast
 * [radius]`), a splash (`+<n>ft Splash`) and `Armor-Piercing`. The rest is the effect text. A paragraph that does not open with a
 * to-hit (an ability) has no head: all of it is the rest.
 */

export const HEAD_TO_HIT = /^(\d+)\s*\+\s*(F|\d+)((?:\s*\+\s*F)*)(?:\s*to hit)?\s*(?:,\s*|(?=\s)|$)/i;
const HEAD_NO_TO_HIT = /^None\s*,\s*/i;
const TYPE_WORD = '(?!(?:sight|damage|none)\\b)[a-z]+(?:\\/[a-z]+)*';
/** `<dice>[+k][+F][*] [<Type>[, <Type>][, or <Type>]] [damage] [(<note>)]`. */
const HEAD_DAMAGE = new RegExp(`^(\\d+d\\d+)\\s*(?:([+\\-−])\\s*(\\d+))?((?:\\s*\\+\\s*F)*)\\*?(?:\\s*,?\\s*(${TYPE_WORD}(?:\\s*,\\s*(?:or\\s+)?${TYPE_WORD})*))?(?:\\s+damage)?(?:\\s*(\\([^)]*\\)))?(?=[\\s,.]|$)`, 'i');
const HEAD_NO_DAMAGE = /^No damage\b/i;
const HEAD_RANGE = /^(\d+)\s*ft\.?\s+range\b/i;
const HEAD_SIGHT = /^sight range\b/i;
const HEAD_AREA = /^(\d+)\s*ft\.?\s+(Cone|Line|Burst|Blast)(?:\s+(radius|range))?\b/i;
const HEAD_SPLASH = /^\+\s*(\d+)\s*ft\.?\s+Splash\b/i;
const HEAD_PIERCING = /^Armor-Piercing\b/i;

/**
 * Read the clauses of an attack paragraph's head (the text after its label).
 * @param {string} text
 * @returns {{ hit: RegExpExecArray|null, autoHit: RegExpExecArray|null, damageKind: 'dice'|'none'|'unread'|'absent'|null,
 *   damage: RegExpExecArray|null, afterDamage: string, range: RegExpExecArray|null, sight: boolean, area: RegExpExecArray|null,
 *   splash: RegExpExecArray|null, piercing: boolean, reach: boolean, rest: string }}
 *   `damageKind`: `dice` (`damage` holds the match), `none` (`No damage`), `unread` (dice that no clause reads), `absent` (no
 *   damage clause; `afterDamage` is the text the reach clauses were read from), null when there is no head; `rest` is the text
 *   after the head, leading punctuation dropped
 */
export function splitAttackHead(text) {
  let s = String(text ?? '').trim();
  const take = (re) => { const m = re.exec(s); if (m) s = s.slice(m[0].length).replace(/^[\s,.]+/, ''); return m; };
  const head = { hit: null, autoHit: null, damageKind: null, damage: null, afterDamage: '', range: null, sight: false, area: null, splash: null, piercing: false, reach: false, rest: '' };
  head.hit = take(HEAD_TO_HIT);
  head.autoHit = head.hit ? null : take(HEAD_NO_TO_HIT);
  if (head.hit || head.autoHit) {
    head.damage = take(HEAD_DAMAGE);
    if (head.damage) head.damageKind = 'dice';
    else if (take(HEAD_NO_DAMAGE)) head.damageKind = 'none';
    else head.damageKind = /^\d+d\d+/i.test(s) ? 'unread' : 'absent';
    head.afterDamage = s;
    for (let more = true; more;) {
      more = false;
      let m;
      if ((m = take(HEAD_RANGE))) { head.range = m; head.reach = more = true; } else if (take(HEAD_SIGHT)) { head.sight = true; head.reach = more = true; } else if ((m = take(HEAD_AREA))) {
        head.area = m;
        head.splash = null;
        head.reach = more = true;
      } else if ((m = take(HEAD_SPLASH)) && head.area) { head.splash = m; more = true; } else if (take(HEAD_PIERCING)) { head.piercing = true; more = true; }
    }
  }
  head.rest = s.replace(/^[\s.,]+/, '');
  return head;
}

/**
 * Where the next attack's head begins inside a paragraph: its label (one to five capitalised words, which may print no colon, so
 * the stat block's paragraphs run together) and then a to-hit with the words "to hit".
 */
export const NEXT_HEAD = /(?:^|\s)(?:[A-Z][\w\u2019'-]*\s+){1,5}(?=\d+\s*\+\s*(?:F|\d+)(?:\s*\+\s*F)*\s+to hit,)/;

/**
 * The effect text of an attack paragraph, as printed: the note in parentheses that follows the damage (`(see below)`), then the
 * text after the head, up to the head of the next attack when one runs on in the same paragraph. The same text
 * `scripts/sourcery/stat-blocks.mjs` reads as the attack's effect sentences.
 */
export const attackEffects = (head) => {
  const cut = NEXT_HEAD.exec(head.rest);
  return [head.damage?.[6], cut ? head.rest.slice(0, cut.index) : head.rest].filter(Boolean).join(' ');
};

/** The effect text of an attack paragraph (`<label>: <head> <effects>`), '' when it has no label. */
export function attackTail(paragraph) {
  const at = String(paragraph ?? '').indexOf(':');
  return at >= 0 ? attackEffects(splitAttackHead(paragraph.slice(at + 1))) : '';
}
