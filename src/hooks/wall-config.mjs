/**
 * The fieldsets the system adds to Foundry's Wall Config (the `scene-config.mjs` pattern).
 *
 * "Hidden door": how well a secret door is hidden, the Difficulty or maker that sets it, who built it (Escape Plan reads
 * that, core p. 191), what the finder reads and the Perception penalties the GM sets (p. 196). It shows while the door type is Secret.
 *
 * "Lock": the tier, a typed Difficulty or a maker, the key id, the lock's state, the debuffs a failed bash lands and the trap
 * the door springs (core p. 195). It shows while the wall is a door, and writes through the lock host only.
 *
 * No input has a `name` (GEMINI 5): the form harvester never sees them. A change writes the wall's hidden flag straight away
 * with `render: false`, so the open form keeps what the GM has typed but not saved. Only a user who can edit the wall sees it.
 */
import { runKeyed } from '../utils/keyed-queue.mjs';
import { langText } from '../utils/lang-text.mjs';
import { hiddenOf, hiddenPatch, isSecretDoor } from '../utils/obstacle/hidden-door-flag.mjs';
import { wallLockHost } from '../utils/obstacle/lock-host.mjs';
import { TRAP_CONCEALMENT, LOCK_TIERS, LOCK_STATES } from '../data/rules/obstacle-rules.mjs';
import { getAvailableDebuffs } from '../sheets/item/catalogs.mjs';
import { identifierEntries } from '../sheets/item/context-pick-list.mjs';

/** The attributes that mark the injected fieldsets (and keep each injection idempotent). */
const HIDDEN_FIELDSET_ATTR = 'data-cog-hidden-door';
const LOCK_FIELDSET_ATTR = 'data-cog-door-lock';

const text = langText({
  'COG.Obstacle.Hidden.Legend': 'Hidden door (Sprinter RPG)',
  'COG.Obstacle.Hidden.Concealment': 'How well hidden',
  'COG.Obstacle.Hidden.Dc': 'Difficulty to find',
  'COG.Obstacle.Hidden.DcHint': 'Empty: Unopposed, 10 + 2 × Floor.',
  'COG.Obstacle.Hidden.MakerName': 'Maker',
  'COG.Obstacle.Hidden.MakerInt': 'Maker Int Mod',
  'COG.Obstacle.Hidden.MakerHint': 'A maker with an Int Mod makes the check Opposed: 10 + Int Mod + Floor.',
  'COG.Obstacle.Hidden.CraftRank': 'Built at Rank',
  'COG.Obstacle.Hidden.CraftHint': 'The Fabricate or Engineering Rank of whoever built it. A crawler with Escape Plan at that Rank or more sees it as they pass. Empty: dungeon-built.',
  'COG.Obstacle.Hidden.Natural': 'Natural passage',
  'COG.Obstacle.Hidden.NaturalHint': 'Escape Plan never reveals a passage that is entirely natural.',
  'COG.Obstacle.Hidden.FoundText': 'When found, they read',
  'COG.Obstacle.Hidden.ObviousBonus': 'Bonus when obvious',
  'COG.Obstacle.Hidden.NoticeLight': 'Light penalty',
  'COG.Obstacle.Hidden.NoticeClutter': 'Clutter penalty',
  'COG.Obstacle.Hidden.NoticeWindow': 'Short-window penalty',
  'COG.Obstacle.Hidden.NoticeRange': 'Range penalty',
  'COG.Obstacle.Hidden.NoticeHint': 'Perception penalties are typed here, normally 0 or below. The book halves clutter at Rank 5, a short window at Rank 10 and range at Rank 15.',
  'COG.Obstacle.LockFields.Legend': 'Lock (Sprinter RPG)',
  'COG.Obstacle.LockFields.Locked': 'Locked',
  'COG.Obstacle.LockFields.LockedHint': 'Whether it is locked now. A pick, a bash or a key unlocks it.',
  'COG.Obstacle.LockFields.Tier': 'Kind of lock',
  'COG.Obstacle.LockFields.Dc': 'Difficulty to pick',
  'COG.Obstacle.LockFields.DcHint': 'Empty: Unopposed, 10 + 2 × Floor. A more complex lock has a higher number the GM types.',
  'COG.Obstacle.LockFields.MakerName': 'Maker',
  'COG.Obstacle.LockFields.MakerInt': 'Maker Int Mod',
  'COG.Obstacle.LockFields.MakerHint': 'A maker with an Int Mod makes picking Opposed: 10 + Int Mod + Floor.',
  'COG.Obstacle.LockFields.KeyId': 'Key id',
  'COG.Obstacle.LockFields.KeyHint': 'A key item opens this lock when its identifier is this id.',
  'COG.Obstacle.LockFields.State': 'Lock state',
  'COG.Obstacle.LockFields.StateHint': 'The door\'s own locked state decides whether it is locked. This only records how it was opened.',
  'COG.Obstacle.LockFields.BashFail': 'Debuffs when a bash fails badly',
  'COG.Obstacle.LockFields.BashFailHint': 'Debuff identifiers, comma separated. The GM lands them from the card.',
  'COG.Obstacle.LockFields.Trap': 'Trap behind the door',
  'COG.Obstacle.LockFields.TrapHint': 'The uuid of a trap behaviour that springs when the door is bashed or opened unpicked.'
});

const NOTICE_KEYS = Object.freeze(['light', 'clutter', 'window', 'range']);

/** The root element of a render hook: AppV2 passes an HTMLElement; an older caller may pass a jQuery-like list. */
export const rootOf = (element) => (element?.querySelector ? element : element?.[0] ?? null);

const localised = (key) => globalThis.game?.i18n?.localize?.(key) ?? key;

export function canEdit(app, wall) {
  if (app?.isEditable === false) return false;
  return Boolean(globalThis.game?.user?.isGM || wall?.isOwner);
}

/** Read a number input: empty is null, anything else a whole number. */
const numberOrNull = (input) => (input.value === '' ? null : Math.trunc(Number(input.value)));

/**
 * The small DOM builders the fieldsets share: an element, a labelled form group, an input whose change calls back.
 * @param {Document} doc
 */
function fieldKit(doc) {
  const make = (tag, className, content) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  };
  const group = (label, control, hint) => {
    const g = make('div', 'form-group');
    g.append(make('label', '', label));
    const fields = make('div', 'form-fields');
    fields.append(control);
    g.append(fields);
    if (hint) g.append(make('p', 'hint', hint));
    return g;
  };
  const input = (type, value, onChange) => {
    const node = doc.createElement('input');
    node.type = type;
    if (type === 'checkbox') node.checked = value === true;
    else node.value = value ?? '';
    node.addEventListener('change', (event) => { event?.stopPropagation?.(); onChange(node); });
    return node;
  };
  return { make, group, input };
}

/**
 * Add the Hidden fieldset to a rendered Wall Config, once, and keep its visibility on the door type.
 * @param {object} app the WallConfig application (`app.document` is the WallDocument)
 * @param {HTMLElement} element the rendered application element
 * @returns {HTMLElement|null} the fieldset, or null when nothing was added
 */
function injectHiddenFieldset(app, element) {
  const root = rootOf(element);
  const wall = app?.document;
  if (!root || !wall || !canEdit(app, wall)) return null;
  if (root.querySelector(`[${HIDDEN_FIELDSET_ATTR}]`)) return null;
  const doc = root.ownerDocument ?? globalThis.document;
  const host = root.querySelector('form') ?? root;
  if (!doc) return null;

  const hidden = hiddenOf(wall);
  // One write at a time: each starts from what the one before it stored, so quick edits never undo each other
  const write = (patch) => runKeyed(`wall-hidden:${wall.uuid}`, () => wall.update(hiddenPatch(foundry.utils.mergeObject(hiddenOf(wall), patch)), { render: false }))
    .catch((err) => console.warn('Sprinter RPG | Could not save the hidden door:', err));
  const { make, group, input } = fieldKit(doc);

  const fieldset = make('fieldset', 'cog-wall-hidden');
  fieldset.setAttribute(HIDDEN_FIELDSET_ATTR, '');
  fieldset.append(make('legend', '', text('COG.Obstacle.Hidden.Legend')));

  const select = doc.createElement('select');
  for (const def of Object.values(TRAP_CONCEALMENT)) {
    const option = doc.createElement('option');
    option.value = def.tag;
    option.textContent = localised(def.label);
    option.selected = def.tag === hidden.concealment;
    select.append(option);
  }
  select.addEventListener('change', (event) => { event?.stopPropagation?.(); write({ concealment: select.value }); });
  const concealmentHint = Object.values(TRAP_CONCEALMENT).map((def) => def.extension && def.tag === hidden.concealment ? localised(def.extension) : '').find(Boolean) ?? '';
  fieldset.append(group(text('COG.Obstacle.Hidden.Concealment'), select, concealmentHint));
  fieldset.append(group(text('COG.Obstacle.Hidden.Dc'), input('number', hidden.dc, (n) => write({ dc: numberOrNull(n) })), text('COG.Obstacle.Hidden.DcHint')));
  fieldset.append(group(text('COG.Obstacle.Hidden.MakerName'), input('text', hidden.maker.name, (n) => write({ maker: { name: n.value } }))));
  fieldset.append(group(text('COG.Obstacle.Hidden.MakerInt'), input('number', hidden.maker.intMod, (n) => write({ maker: { intMod: numberOrNull(n) } })), text('COG.Obstacle.Hidden.MakerHint')));
  fieldset.append(group(text('COG.Obstacle.Hidden.CraftRank'), input('number', hidden.craftRank, (n) => write({ craftRank: numberOrNull(n) })), text('COG.Obstacle.Hidden.CraftHint')));
  fieldset.append(group(text('COG.Obstacle.Hidden.Natural'), input('checkbox', hidden.natural, (n) => write({ natural: n.checked })), text('COG.Obstacle.Hidden.NaturalHint')));
  fieldset.append(group(text('COG.Obstacle.Hidden.FoundText'), input('text', hidden.foundText, (n) => write({ foundText: n.value }))));
  fieldset.append(group(text('COG.Obstacle.Hidden.ObviousBonus'), input('number', hidden.obviousBonus, (n) => write({ obviousBonus: numberOrNull(n) ?? 0 }))));
  NOTICE_KEYS.forEach((key, index) => {
    const label = text(`COG.Obstacle.Hidden.Notice${key[0].toUpperCase()}${key.slice(1)}`);
    fieldset.append(group(label, input('number', hidden.notice[key], (n) => write({ notice: { [key]: numberOrNull(n) ?? 0 } })), index === NOTICE_KEYS.length - 1 ? text('COG.Obstacle.Hidden.NoticeHint') : ''));
  });

  // Shown only while the door type is Secret: the selector's change flips it without a render
  const doorSelect = root.querySelector('select[name="door"]');
  const sync = () => { fieldset.hidden = doorSelect ? Number(doorSelect.value) !== Number(globalThis.CONST?.WALL_DOOR_TYPES?.SECRET ?? 2) : !isSecretDoor(wall); };
  doorSelect?.addEventListener('change', sync);
  sync();
  host.append(fieldset);
  return fieldset;
}

/** Whether the wall is a door of any kind: core's door type is not None. */
const isDoorWall = (wall) => Number(wall?.door) > 0;

/**
 * The Lock fieldset for a lock host (a door wall's or a cache's): tier, Difficulty or maker, key id, state, the bash fail
 * debuffs and, for a door, the trap behind it. A cache's also has a Locked checkbox and no trap field (its linked trap is a
 * field of the cache behavior). Every write goes through the host.
 * @param {Document} doc
 * @param {ReturnType<typeof wallLockHost>} lockHost
 * @returns {HTMLElement}
 */
export function buildLockFieldset(doc, lockHost) {
  const lock = lockHost.read();
  const queued = (job) => runKeyed(`lock-fields:${lockHost.uuid}`, job);
  const write = (patch) => queued(() => lockHost.write(foundry.utils.mergeObject(lockHost.read(), patch))).catch((err) => console.warn('Sprinter RPG | Could not save the lock:', err));
  const { make, group, input } = fieldKit(doc);
  const select = (defs, current, onChange) => {
    const node = doc.createElement('select');
    for (const def of Object.values(defs)) {
      const option = doc.createElement('option');
      option.value = def.tag;
      option.textContent = localised(def.label);
      option.selected = def.tag === current;
      node.append(option);
    }
    node.addEventListener('change', (event) => { event?.stopPropagation?.(); onChange(node.value); });
    return node;
  };

  const fieldset = make('fieldset', 'cog-wall-lock');
  fieldset.append(make('legend', '', text('COG.Obstacle.LockFields.Legend')));
  if (typeof lockHost.setLocked === 'function') {
    fieldset.append(group(text('COG.Obstacle.LockFields.Locked'), input('checkbox', lockHost.isLocked(), (n) => queued(() => lockHost.setLocked(n.checked)).catch((err) => console.warn('Sprinter RPG | Could not save the lock:', err))), text('COG.Obstacle.LockFields.LockedHint')));
  }
  fieldset.append(group(text('COG.Obstacle.LockFields.Tier'), select(LOCK_TIERS, lock.tier, (value) => write({ tier: value }))));
  fieldset.append(group(text('COG.Obstacle.LockFields.Dc'), input('number', lock.dc, (n) => write({ dc: numberOrNull(n) })), text('COG.Obstacle.LockFields.DcHint')));
  fieldset.append(group(text('COG.Obstacle.LockFields.MakerName'), input('text', lock.maker.name, (n) => write({ maker: { name: n.value } }))));
  fieldset.append(group(text('COG.Obstacle.LockFields.MakerInt'), input('number', lock.maker.intMod, (n) => write({ maker: { intMod: numberOrNull(n) } })), text('COG.Obstacle.LockFields.MakerHint')));
  fieldset.append(group(text('COG.Obstacle.LockFields.KeyId'), input('text', lock.keyId, (n) => write({ keyId: n.value })), text('COG.Obstacle.LockFields.KeyHint')));
  fieldset.append(group(text('COG.Obstacle.LockFields.State'), select(LOCK_STATES, lock.state, (value) => write({ state: value })), text('COG.Obstacle.LockFields.StateHint')));
  const debuffs = input('text', lock.bashFailDebuffs.join(', '), (n) => write({ bashFailDebuffs: n.value }));
  const listId = `cog-lock-debuffs-${lockHost.uuid ?? 'lock'}`;
  debuffs.setAttribute('list', listId);
  const options = doc.createElement('datalist');
  options.id = listId;
  fieldset.append(group(text('COG.Obstacle.LockFields.BashFail'), debuffs, text('COG.Obstacle.LockFields.BashFailHint')));
  fieldset.append(options);
  getAvailableDebuffs().then((defs) => {
    for (const entry of identifierEntries(defs)) {
      const option = doc.createElement('option');
      option.value = entry.value;
      option.label = entry.label;
      options.append(option);
    }
  }).catch(() => {});
  if (lockHost.kind === 'door') fieldset.append(group(text('COG.Obstacle.LockFields.Trap'), input('text', lock.trapUuid, (n) => write({ trapUuid: n.value })), text('COG.Obstacle.LockFields.TrapHint')));
  return fieldset;
}

/**
 * Add the Lock fieldset to a rendered Wall Config, once, shown while the wall is a door. Every write goes through the lock
 * host (`wallLockHost(wall).write`), never to the flag directly.
 * @param {object} app the WallConfig application (`app.document` is the WallDocument)
 * @param {HTMLElement} element the rendered application element
 * @returns {HTMLElement|null} the fieldset, or null when nothing was added
 */
function injectLockFieldset(app, element) {
  const root = rootOf(element);
  const wall = app?.document;
  if (!root || !wall || !canEdit(app, wall)) return null;
  if (root.querySelector(`[${LOCK_FIELDSET_ATTR}]`)) return null;
  const doc = root.ownerDocument ?? globalThis.document;
  const host = root.querySelector('form') ?? root;
  if (!doc) return null;

  const fieldset = buildLockFieldset(doc, wallLockHost(wall));
  fieldset.setAttribute(LOCK_FIELDSET_ATTR, '');

  // Shown only while the wall is a door: the type selector's change flips it without a render
  const doorSelect = root.querySelector('select[name="door"]');
  const sync = () => { fieldset.hidden = doorSelect ? !(Number(doorSelect.value) > 0) : !isDoorWall(wall); };
  doorSelect?.addEventListener('change', sync);
  sync();
  host.append(fieldset);
  return fieldset;
}

/** Register the Wall Config hook. Called once from the init hook. */
export function registerWallConfigHooks() {
  globalThis.Hooks?.on?.('renderWallConfig', (app, element) => {
    const hidden = injectHiddenFieldset(app, element);
    injectLockFieldset(app, element);
    return hidden;
  });
}
