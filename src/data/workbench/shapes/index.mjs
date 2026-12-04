/**
 * src/data/workbench/shapes/index.mjs
 * Importing this registers every core shape (each file calls `registerWorkbenchShape`). The plain fallback is not
 * registered: `shapeFor` returns it.
 */
import './blade.mjs';
import './axe.mjs';
import './bow.mjs';
import './slingshot.mjs';
import './haft.mjs';
import './crossbow.mjs';
import './firearm.mjs';
import './shuriken.mjs';
