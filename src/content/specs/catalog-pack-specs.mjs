/**
 * src/content/specs/catalog-pack-specs.mjs
 * The four catalog rows of `PACK_SPECS` (skills, spells, buffs, items) and the stamping every bundled spec list shares. A
 * catalog copy a build embeds in a crawler (`characters-build.mjs`) must carry the same bundled source stamp the pack
 * documents carry, so the build-time resolver compiles these very rows and `index.mjs` spreads them into `PACK_SPECS`.
 */
import { COG_SKILLS } from './skills.mjs';
import { COG_SPELLS } from './spells.mjs';
import { COG_BUFFS, COG_DEBUFFS } from './buffs.mjs';
import { COG_ITEMS } from './items.mjs';
import { COG_RACES } from './races.mjs';
import { COG_CLASSES } from './classes.mjs';
// Registers the race and class delegates (the point-buy compiler is pure, no Foundry globals).
import '../../data/builders/point-buy-payload.mjs';
import { stampSpec, BUNDLED_SET_ID } from '../../utils/content-source.mjs';
import { BUNDLED_AUTHORSHIP, authorshipFor } from './authorship.mjs';

/** The source stamp of the bundled cog documents (7.7c; the 7.16 authorship is added per document); the floor tables are theme `all` and get none. */
const BUNDLED_STAMP = Object.freeze({ theme: 'cog', set: BUNDLED_SET_ID });

/** Datasets whose entries carry no `type` of their own; each carries the bundled source stamp. */
const bundledStamp = entry => ({ ...BUNDLED_STAMP, authorship: authorshipFor(entry._id, BUNDLED_AUTHORSHIP) });
export const typed = (type, list) => list.map(entry => stampSpec({ type, ...entry }, bundledStamp(entry)));
export const bundled = list => list.map(entry => stampSpec(entry, bundledStamp(entry)));

export const CATALOG_PACK_SPECS = Object.freeze([
  { pack: 'skills', documentName: 'Item', delegate: false, specs: typed('skill', COG_SKILLS) },
  { pack: 'spells', documentName: 'Item', delegate: false, specs: typed('spell', COG_SPELLS) },
  { pack: 'buffs', documentName: 'Item', delegate: false, specs: [...typed('buff', COG_BUFFS), ...typed('debuff', COG_DEBUFFS)] },
  { pack: 'items', documentName: 'Item', delegate: false, specs: bundled(COG_ITEMS) },
  { pack: 'races', documentName: 'Item', specs: typed('race', COG_RACES) },
  { pack: 'classes', documentName: 'Item', specs: typed('class', COG_CLASSES) }
]);
