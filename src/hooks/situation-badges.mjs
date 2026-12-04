/**
 * Small badges on tokens that carry attack situation marks (cover, high ground, Unseen, light), so the GM sees at a glance
 * what is set. Drawn for everyone who sees the token; scene marks carry no token and get no badge. `badgesFor` is the
 * pure list; the rest is canvas glue, checked live. Marks are read through `situation-marks.mjs`.
 */
import { marksInForce } from '../utils/attack/situation-marks.mjs';
import { markLabel } from '../utils/attack/situation-panel.mjs';
import { MARK_KINDS } from '../data/rules/attack-situation-rules.mjs';
import { STOCK_SITUATIONS } from '../data/tag-vocabulary.mjs';
import { themeColour } from './token-ruler.mjs';

const CONTAINER_NAME = 'cog-situation-badges';
/** A badge's side as a share of the token's width, with a floor in pixels so it stays readable on a small token. */
const BADGE_SCALE = 0.22;
const BADGE_MIN_PX = 14;
/** Gap between badges, as a share of a badge's side. */
const BADGE_GAP = 0.15;
/** The icon's share of its backing disc. */
const ICON_SHARE = 0.7;
const RING_WIDTH_PX = 1.5;
const FILL_TOKEN = '--cog-surface';
const RING_TOKEN = '--cog-accent';

const FALLBACK_ICON = 'icons/svg/target.svg';
/** Foundry core icons by tag; a settable tag not listed here takes the fallback. */
const TAG_ICONS = Object.freeze({
  [STOCK_SITUATIONS.cover]: 'icons/svg/shield.svg',
  [STOCK_SITUATIONS.darkness]: 'icons/svg/light-off.svg',
  [STOCK_SITUATIONS.dimLight]: 'icons/svg/light-off.svg',
  [STOCK_SITUATIONS.severeWeather]: 'icons/svg/lightning.svg',
  [STOCK_SITUATIONS.shiftingGround]: 'icons/svg/stone-path.svg',
  [STOCK_SITUATIONS.higherGround]: 'icons/svg/up.svg'
});
const UNSEEN_ICON = 'icons/svg/invisible.svg';
const LIGHT_ICONS = Object.freeze({ bright: 'icons/svg/sun.svg', dim: 'icons/svg/light-off.svg', dark: 'icons/svg/light-off.svg' });

const iconOf = (m) => (m.kind === MARK_KINDS.unseen ? UNSEEN_ICON : m.kind === MARK_KINDS.light ? (LIGHT_ICONS[m.band] ?? FALLBACK_ICON) : (TAG_ICONS[m.tag] ?? FALLBACK_ICON));

/** One badge per mark in force, in the marks' order: `{ id, icon, label }`. Pure. */
function badgesFor(marks) {
  return (Array.isArray(marks) ? marks : []).map((m) => ({ id: m.id, icon: iconOf(m), label: markLabel(m) }));
}

function clearBadges(token) {
  const old = token.cogSituationBadges ?? token.getChildByName?.(CONTAINER_NAME);
  if (old) {
    token.removeChild?.(old);
    old.destroy?.({ children: true });
  }
  token.cogSituationBadges = null;
}

/** A filled disc with an accent ring (PIXI 7 `beginFill` or PIXI 8 `circle().fill()`). */
function disc(PIXI, radius, fill, ring) {
  const g = new PIXI.Graphics();
  if (typeof g.beginFill === 'function') {
    g.lineStyle(RING_WIDTH_PX, ring, 1);
    g.beginFill(fill, 1);
    g.drawCircle(radius, radius, radius);
    g.endFill();
  } else {
    g.circle(radius, radius, radius).fill(fill).stroke({ width: RING_WIDTH_PX, color: ring });
  }
  return g;
}

function drawBadges(token, badges) {
  const PIXI = globalThis.PIXI;
  const w = token.w ?? token.document?.width ?? 100;
  const h = token.h ?? w;
  const side = Math.max(BADGE_MIN_PX, w * BADGE_SCALE);
  const step = side * (1 + BADGE_GAP);
  const perRow = Math.max(1, Math.floor((w + side * BADGE_GAP) / step));
  const fill = themeColour(FILL_TOKEN, 0xffffff);
  const ring = themeColour(RING_TOKEN, 0xc0392b);
  const box = new PIXI.Container();
  box.name = CONTAINER_NAME;
  badges.forEach((badge, i) => {
    const cell = new PIXI.Container();
    cell.name = `${CONTAINER_NAME}-${badge.id}`;
    cell.cogLabel = badge.label;
    cell.addChild(disc(PIXI, side / 2, fill, ring));
    const icon = PIXI.Sprite.from(badge.icon);
    const inner = side * ICON_SHARE;
    icon.width = inner;
    icon.height = inner;
    icon.x = (side - inner) / 2;
    icon.y = (side - inner) / 2;
    cell.addChild(icon);
    cell.x = (i % perRow) * step;
    // Rows stack upward from the token's lower-left corner
    cell.y = -Math.floor(i / perRow) * step;
    box.addChild(cell);
  });
  box.x = 0;
  box.y = h - side;
  token.addChild(box);
  token.cogSituationBadges = box;
  box.cogSignature = badges.map((b) => b.id).join('|');
}

/** Redraw (or remove) one token's badges. */
function refreshBadges(token) {
  if (!token || !globalThis.PIXI?.Container) return;
  const marks = marksInForce(token.document ?? token);
  const badges = badgesFor(marks);
  const signature = badges.map((b) => b.id).join('|');
  const current = token.cogSituationBadges;
  if (current && current.cogSignature === signature) return;
  clearBadges(token);
  if (badges.length) drawBadges(token, badges);
}

const refreshAll = () => {
  for (const token of globalThis.canvas?.tokens?.placeables ?? []) refreshBadges(token);
};

let registered = false;
/** Once, from the ready hook. */
export function registerSituationBadgeHooks() {
  if (registered) return;
  registered = true;
  globalThis.Hooks?.on?.('refreshToken', (token) => refreshBadges(token));
  // A flag-only update does not always refresh the token, so a change of flags asks for it.
  globalThis.Hooks?.on?.('updateToken', (doc, changes) => {
    if (changes?.flags) doc?.object?.renderFlags?.set?.({ refreshState: true });
  });
  // A mark that lasts a round or a combat lapses without any token changing.
  for (const name of ['updateCombat', 'deleteCombat']) globalThis.Hooks?.on?.(name, refreshAll);
}
