/**
 * Core kinds of `generatorDisarms` (ways to shut a mob generator off besides damage; 10.99 D5.3), registered at import.
 * `skill` is the trap's skill-check disarm (D5.1); its handler is the disarm engine's (10.99e), so it declares none yet.
 */
import { registerCoreKind } from './registry.mjs';

registerCoreKind('generatorDisarms', {
  id: 'skill',
  label: 'COG.Rows.Kind.GeneratorDisarm.skill.Label',
  hint: 'COG.Rows.Kind.GeneratorDisarm.skill.Hint',
  fields: ['query', 'checks', 'dc']
});

// The opt-in to a linked switch: a `generatorLink` Region (role `switch`) with this generator's key shuts it off (documents/generator/generator-link.mjs)
registerCoreKind('generatorDisarms', {
  id: 'switch',
  label: 'COG.Rows.Kind.GeneratorDisarm.switch.Label',
  hint: 'COG.Rows.Kind.GeneratorDisarm.switch.Hint',
  fields: []
});
