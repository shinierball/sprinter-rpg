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
import './explosive.mjs';
