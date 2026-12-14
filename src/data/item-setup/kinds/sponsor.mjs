/**
 * src/data/item-setup/kinds/sponsor.mjs
 * The sponsor page: its name, its description and what it gives. No mechanic reads a sponsor's fields; its tags are sheet work.
 */
import { registerSetupKind } from '../registry.mjs';
import { NAME_FIELD, DESCRIPTION_FIELD, nameSpec, descriptionSpec, descriptionAnswer, prose } from '../answers.mjs';

registerSetupKind({
  id: 'sponsor',
  icon: 'fa-sack-dollar',
  group: 'backers', order: 30,
  createType: 'sponsor',
  fields: Object.freeze([NAME_FIELD, DESCRIPTION_FIELD, Object.freeze({ id: 'gifts', type: 'textarea' })]),
  // The builder's Quick switch hands its draft back as the seed: the page shows that draft's name, description and gifts.
  start: (seed) => ({ name: prose(seed?.name), description: descriptionAnswer(seed?.system?.description), gifts: prose(seed?.system?.gifts) }),
  toSpec: (answers) => ({ ...nameSpec(answers), system: { ...descriptionSpec(answers), gifts: prose(answers?.gifts) } })
});
