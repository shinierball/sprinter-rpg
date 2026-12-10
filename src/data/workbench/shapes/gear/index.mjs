/**
 * src/data/workbench/shapes/gear/index.mjs
 * The gear drawings (10.58 section 4). The order of these imports is the order the drawings register in, and `shapeFor` reads
 * `matches` in it: the first drawing whose `matches(system)` is true wins. So the held variants `mitt` and `lantern` come before
 * `shield` (which matches every hands slot item), then the slot shapes, whose slots are disjoint. `arrow` and `bottle-gear` (10.58c3)
 * are imported before everything here, so they win over every slot shape. The kind's own fallback is the hanger (`../hanger.mjs`),
 * not registered.
 */
import './arrow.mjs';
import './bottle.mjs';
import './mitt.mjs';
import './lantern.mjs';
import './shield.mjs';
import './helmet.mjs';
import './amulet.mjs';
import './chest.mjs';
import './ring.mjs';
import './boots.mjs';
// The rest of the worn slots, body art, and the pet and mount slots; their slots are disjoint, so their order among themselves does not matter.
import './cape.mjs';
import './bracers.mjs';
import './greaves.mjs';
import './belt.mjs';
import './tattoo.mjs';
import './patch.mjs';
import './collar.mjs';
import './barding.mjs';
import './saddle.mjs';
import './pack.mjs';
