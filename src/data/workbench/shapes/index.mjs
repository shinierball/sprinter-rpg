/**
 * src/data/workbench/shapes/index.mjs
 * Importing this registers every core shape (each file calls `registerWorkbenchShape`). The plain fallback is not
 * registered: `shapeFor` returns it.
 * A shape's `id` is permanent: a custom tag's `workbenchShape` stores it in the world's `customTags` setting, so a rename or
 * removal needs a migration of `customTags[*].workbenchShape`.
 */
import './blade.mjs';
import './axe.mjs';
import './bow.mjs';
import './slingshot.mjs';
import './haft.mjs';
import './crossbow.mjs';
import './firearm.mjs';
import './shuriken.mjs';
import './boomerang.mjs';
import './explosive.mjs';
import './loot/treasure-chest.mjs';
import './gear/index.mjs';
import './skill-dummy.mjs';
import './skill-whistle.mjs';
// The spell drawings are picked by `matches` in this order: the caster (an aura is the more visible fact), then the fling, then the plaster.
import './spell-aura.mjs';
import './spell-fling.mjs';
import './spell-plaster.mjs';
import './claw.mjs';
import './mob/biped.mjs';
import './mob/beast.mjs';
import './mob/flyer.mjs';
import './mob/blob.mjs';
