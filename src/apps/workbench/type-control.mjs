/**
 * src/apps/workbench/type-control.mjs
 * The Workbench's Type control, shared by every kind that has one (the weapon's; a Skill's and an attack's later): one select of
 * the types of this world and, for a GM, "Define a new type..." with the drawing to draw it like. A kind's glue calls
 * `workbenchTypeControl({ createType, namespace, options, choose })` and spreads the result into its controls: `context(host, app)`
 * is the select's view (the partial `templates/items/parts/workbench-type-control.hbs` reads it as `typeControl`) and `actions`
 * are `setType`, `defineType` and `cancelTypeDefine` (the controls carry `data-kind-action`). What choosing a type writes is the
 * kind's own (`choose`): the control only picks the type, registers a defined one and draws the form.
 */
import { localiseKey as t } from '../../utils/lang-text.mjs';
import { getTagDefinition, registerCustomTag } from '../../data/tag-definitions.mjs';
import { tagIdFromLabel } from '../../utils/tag/tag-id.mjs';
import { workbenchShape, workbenchShapes } from '../../data/workbench/registry.mjs';

/** The Type select's value for "Define a new type...": no tag id has it, so it can never be a type. */
const DEFINE_VALUE = '__define__';

/** @returns {boolean} whether the viewer may define a type (a custom tag is a world setting) */
const isGM = () => Boolean(globalThis.game?.user?.isGM);

/**
 * @param {object} def
 * @param {string} def.createType the create type whose drawings "Draw it like" lists
 * @param {string} def.namespace the tag namespace a defined type is registered in (`weapon` makes `weapon.<label>`)
 * @param {(host: object) => { types: object[], noHands?: object[] }} def.options the types of this world for this draft, each `{ value, label, selected }`;
 *   `types` and `noHands` are the two option groups
 * @param {(app: object, tagId: string, lead?: string) => Promise<void>} def.choose make `tagId` (or none for '') the draft's type, and say so in `app.status`
 * @returns {{ context: Function, actions: object }}
 */
export function workbenchTypeControl({ createType, namespace, options, choose }) {
  const label = (tagId) => getTagDefinition(tagId)?.label || tagId;
  const shapeChoices = () => [
    { value: '', label: t('COG.Workbench.WeaponType.DrawPlain') },
    ...workbenchShapes(createType).map((shape) => ({ value: shape.id, label: shape.labelKey ? t(shape.labelKey) : shape.id }))
  ];
  return {
    /** The select's view over the draft: the types in two groups with the draft's own selected, and the GM's form while it is open. */
    context(host, app) {
      const found = options(host);
      const types = found.types ?? [];
      const noHands = found.noHands ?? [];
      const groups = [
        { label: t('COG.Workbench.WeaponType.Types'), options: types },
        { label: t('COG.Workbench.WeaponType.NoHands'), options: noHands }
      ].filter((group) => group.options.length);
      const canDefine = isGM();
      return {
        label: t('COG.Workbench.WeaponType.Label'),
        none: t('COG.Workbench.WeaponType.None'),
        noneSelected: ![...types, ...noHands].some((type) => type.selected) && !app.kindState.defining,
        groups,
        canDefine,
        define: t('COG.Workbench.WeaponType.Define'),
        defineValue: DEFINE_VALUE,
        defining: canDefine && Boolean(app.kindState.defining),
        newLabel: t('COG.Workbench.WeaponType.NewLabel'),
        newPlaceholder: t('COG.Workbench.WeaponType.NewPlaceholder'),
        drawLike: t('COG.Workbench.WeaponType.DrawLike'),
        shapes: shapeChoices(),
        defineButton: t('COG.Workbench.WeaponType.DefineButton'),
        cancel: t('COG.Workbench.WeaponType.Cancel')
      };
    },
    actions: {
      /** The Type select changed: a type, none, or "Define a new type..." (which opens the small form). */
      async setType(app, event, target) {
        const value = String(target.value ?? '');
        if (value === DEFINE_VALUE) {
          if (!isGM()) return;
          app.kindState.defining = true;
          await app.render();
          return;
        }
        app.kindState.defining = false;
        await choose(app, value);
      },
      /** The GM's "Define": register `<namespace>.<name>` once (an existing one is chosen as it is), with the drawing picked, and choose it. */
      async defineType(app) {
        if (!isGM()) {
          app.status = t('COG.Workbench.WeaponType.GmOnly');
          await app.render();
          return;
        }
        const typed = String(app.element?.querySelector('[data-weapon-type-define] [data-define-name]')?.value ?? '').trim();
        const like = String(app.element?.querySelector('[data-weapon-type-define] [data-define-like]')?.value ?? '');
        const id = tagIdFromLabel(namespace, typed);
        if (!id) {
          app.status = t('COG.Workbench.WeaponType.NeedName');
          await app.render();
          return;
        }
        const existing = Boolean(getTagDefinition(id));
        if (!existing) {
          await registerCustomTag({
            id, label: typed, namespace, description: t('COG.Workbench.WeaponType.Description'),
            ...(workbenchShape(like) ? { workbenchShape: like } : {})
          });
        }
        app.kindState.defining = false;
        await choose(app, id, t(existing ? 'COG.Workbench.WeaponType.Existing' : 'COG.Workbench.WeaponType.Defined', { type: label(id) }));
      },
      /** Close the "Define" form without defining. */
      async cancelTypeDefine(app) {
        app.kindState.defining = false;
        await app.render();
      }
    }
  };
}
