/**
 * Stored-data migration for every actor type with ability scores: the stored `abilities.<stat>.mod` leaves the schema.
 * The modifier is derived from the enhanced score at every prepare (Table 20) and nothing reads the stored number, so the
 * key is deleted wherever a source holds it (world actors, compendium actors, an unlinked token's delta). Registered at
 * import (the base actor model imports this file).
 */
import { registerMigration } from '../../utils/migrations/registry.mjs';

const STATS = ['str', 'int', 'con', 'dex', 'cha'];

registerMigration({
  id: 'drop-ability-mod',
  release: '8.5.0',
  covers: [
    'field:Actor.crawler:abilities.cha.mod',
    'field:Actor.crawler:abilities.con.mod',
    'field:Actor.crawler:abilities.dex.mod',
    'field:Actor.crawler:abilities.int.mod',
    'field:Actor.crawler:abilities.str.mod',
    'field:Actor.mercenary:abilities.cha.mod',
    'field:Actor.mercenary:abilities.con.mod',
    'field:Actor.mercenary:abilities.dex.mod',
    'field:Actor.mercenary:abilities.int.mod',
    'field:Actor.mercenary:abilities.str.mod',
    'field:Actor.mob:abilities.cha.mod',
    'field:Actor.mob:abilities.con.mod',
    'field:Actor.mob:abilities.dex.mod',
    'field:Actor.mob:abilities.int.mod',
    'field:Actor.mob:abilities.str.mod',
    'field:Actor.npc:abilities.cha.mod',
    'field:Actor.npc:abilities.con.mod',
    'field:Actor.npc:abilities.dex.mod',
    'field:Actor.npc:abilities.int.mod',
    'field:Actor.npc:abilities.str.mod',
    'field:Actor.pet:abilities.cha.mod',
    'field:Actor.pet:abilities.con.mod',
    'field:Actor.pet:abilities.dex.mod',
    'field:Actor.pet:abilities.int.mod',
    'field:Actor.pet:abilities.str.mod'
  ],
  documents: {
    Actor(source) {
      const abilities = source?.system?.abilities;
      if (!abilities || typeof abilities !== 'object') return source;
      for (const stat of STATS) {
        const ability = abilities[stat];
        if (ability && typeof ability === 'object' && 'mod' in ability) delete ability.mod;
      }
      return source;
    }
  }
});
