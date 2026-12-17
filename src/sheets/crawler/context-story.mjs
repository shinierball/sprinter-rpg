/**
 * Story tab context: bonded pets and vehicles, the personal space this crawler owns, and the spaces they
 * only occupy.
 */
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { crawlerRef } from '../../documents/actor/personal-space-links.mjs';
import { crewEntryOf, vehicleOf, vehicleUuidOf } from '../../documents/actor/vehicle-crew.mjs';
import { crewCapacity, readCrew, vehicleRoleSelectOptions } from '../../data/rules/vehicle-crew-rules.mjs';
import { STORY_TRAITS, storyTableView } from '../../data/rules/background-table-rules.mjs';
import { DEFAULT_SIZE, sizeName } from '../../data/sizes.mjs';
import { vehicleKindInfo } from '../../data/rules/vehicle-rules.mjs';
import { PET_ATTITUDES, sanitizePetAttitude } from '../../data/rules/pet-rules.mjs';
import { petLimitFor, tamingReadout } from '../../documents/actor/pet-checks.mjs';
import { TOP_TEN_PLACES, topTenBounty, topTenOf, topTenStairwellPayout } from '../../data/rules/top-ten.mjs';
import { benefactorText, benefactorView } from '../../documents/actor/sponsor-box.mjs';
import { effectiveFloor } from '../../utils/character/race-class-floor.mjs';
import { longRestHours } from '../../data/rules/rest-rules.mjs';
import { notorietyOf } from '../../utils/character/notoriety.mjs';

const NUMBER_FORMAT = new Intl.NumberFormat('en-US');

/** The Top Ten select, and the bounty line (or the "opens on the Fourth Floor" hint) for the crawler's place. */
function topTenContext(actor) {
  const i18n = globalThis.game?.i18n;
  const t = (key, data) => (data ? i18n?.format?.(key, data) : i18n?.localize?.(key)) ?? key;
  const place = topTenOf(actor);
  const options = [{ value: '', label: '—', selected: place === null }];
  for (let n = 1; n <= TOP_TEN_PLACES; n++) options.push({ value: n, label: t(`COG.TopTen.Place.${n}`), selected: n === place });
  const floor = effectiveFloor(actor);
  const bounty = topTenBounty(place, floor);
  const payout = topTenStairwellPayout(place, floor);
  const line = bounty === null ? '' : t('COG.TopTen.Line', {
    place: t(`COG.TopTen.Place.${place}`), bounty: NUMBER_FORMAT.format(bounty), payout: NUMBER_FORMAT.format(payout)
  });
  return { options, line, hint: place !== null && bounty === null ? t('COG.TopTen.Hint') : '' };
}

/** Whether this user may open a vehicle's sheet: the GM, or anyone the vehicle does not refuse to let observe it. */
export const canViewVehicle = (vehicle) => Boolean(globalThis.game?.user?.isGM || vehicle?.testUserPermission?.(globalThis.game?.user, 'OBSERVER') !== false);

/** A vehicle kind's label, localized when the i18n service is up. */
const vehicleKindLabel = (id) => {
  const label = vehicleKindInfo(id).label;
  return globalThis.game?.i18n?.localize?.(label) ?? label;
};

/** Story box look per trait; the table's name and die come from the registry. */
const STORY_BOXES = Object.freeze({
  pastTrauma: { label: 'Past Traumas', icon: 'fa-heart-crack', color: 'cog-text-accent', noun: 'trauma' },
  looseEnds: { label: 'Loose Ends', icon: 'fa-link-slash', color: 'cog-text-warning', noun: 'loose ends' },
  regrets: { label: 'Regrets', icon: 'fa-clock-rotate-left', color: 'cog-text-info', noun: 'regrets' }
});

/** The user can open the space sheet (a space that has not been shared yet is listed but not openable). */
const canView = (space) => Boolean(globalThis.game?.user?.isGM || space.testUserPermission?.(globalThis.game?.user, 'LIMITED') !== false);

/** Seats readout for a vehicle: "3/4 seats", "3 aboard" when it has no limit. */
function seatsLabel(vehicle) {
  const aboard = readCrew(vehicle.system).occupants.length;
  const cap = crewCapacity(vehicle.system);
  return cap.limited ? `${aboard}/${cap.total} seats` : `${aboard} aboard`;
}

/**
 * @param {object} context
 * @param {Actor} actor
 */
export function prepareStory(context, actor) {
  // An NPC stores no companion links, so its sheet offers no companion roster
  context.hasCompanions = Boolean(actor.system?.companions);
  context.topTen = topTenContext(actor);
  context.notoriety = { value: notorietyOf(actor), editable: Boolean(globalThis.game?.user?.isGM), tooltip: globalThis.game?.i18n?.localize?.('COG.Notoriety.Tooltip') ?? 'COG.Notoriety.Tooltip' };
  const benefactorLines = benefactorView(actor, effectiveFloor(actor));
  context.benefactor = { lines: benefactorLines, canClear: Boolean(globalThis.game?.user?.isGM) && Boolean(benefactorLines.length), clearLabel: benefactorText('COG.Sponsor.Benefactor.Clear'), clearTip: benefactorText('COG.Sponsor.Benefactor.ClearTip') };
  // Past Trauma / Loose Ends / Regrets boxes: the roll button names the registered table and its die. No table, no button.
  context.storyTables = STORY_TRAITS.map(key => {
    const box = STORY_BOXES[key];
    const view = storyTableView(key);
    const die = view.formula || '';
    return {
      key,
      ...box,
      hasTable: view.hasTable,
      tableName: view.tableName,
      formula: die,
      heading: view.hasTable && view.tableName ? `${box.label.toUpperCase()} (${view.tableName})` : box.label.toUpperCase(),
      rollLabel: die ? `Roll ${die}` : 'Roll',
      rollTitle: `Roll ${die || 'the die'} on ${view.tableName || box.label}`,
      placeholder: view.hasTable ? `Type custom ${box.noun} or click ${die ? `Roll ${die}` : 'Roll'}...` : `Type custom ${box.noun}...`,
      value: actor.system?.details?.[key] ?? ''
    };
  });
  context.hasStoryTables = context.storyTables.some(t => t.hasTable);

  context.bondedPets = actor.getBondedPets().map(p => ({
    id: p.id,
    name: p.name,
    img: p.img || p.prototypeToken?.texture?.src || 'icons/svg/pawprint.svg',
    level: p.system?.details?.level || 1,
    creatureType: p.system?.details?.creatureType || 'Beast',
    size: sizeName(p.system?.attributes?.size || DEFAULT_SIZE),
    hp: p.system?.attributes?.hp || { value: 0, max: 0, pct: 100 },
    isRideable: typeof p.canBeRiddenBy === 'function' ? p.canBeRiddenBy(actor) : false,
    isRidden: p.system?.details?.riderId === actor.id,
    riderName: p.getRiderActor?.()?.name || '',
    attitudeLabel: PET_ATTITUDES[sanitizePetAttitude(p.system?.details?.attitude)].label,
    taming: tamingReadout(p),
    actor: p
  }));

  // "Pets 1/1": the pets counted against the limit (a dedicated mount is not one).
  context.petCountLabel = `Pets ${context.bondedPets.filter((p) => p.actor?.system?.details?.isMount !== true).length}/${petLimitFor(actor)}`;

  // The vehicle this actor is aboard (bonded or not) and the state of each bonded vehicle's row.
  const current = vehicleOf(actor);
  const entry = current ? crewEntryOf(current, actor) : null;
  context.aboard = entry ? {
    vehicleUuid: vehicleUuidOf(current),
    vehicleId: current.id,
    name: current.name,
    img: current.img || current.prototypeToken?.texture?.src || 'icons/svg/shield.svg',
    isPilot: entry.isPilot,
    role: entry.role,
    roleOptions: vehicleRoleSelectOptions(entry.role),
    seatsLabel: seatsLabel(current),
    hullLabel: `Hull ${current.system?.attributes?.hp?.value ?? 0}/${current.system?.attributes?.hp?.max ?? 0}`,
    canOpen: canViewVehicle(current)
  } : null;

  context.bondedVehicles = actor.getBondedVehicles().map(v => ({
    id: v.id,
    name: v.name,
    img: v.img || v.prototypeToken?.texture?.src || 'icons/svg/shield.svg',
    vehicleKind: vehicleKindLabel(v.system?.kind),
    size: sizeName(v.system?.attributes?.size || 'large'),
    hp: v.system?.attributes?.hp || { value: 0, max: 0, pct: 100 },
    dr: v.system?.attributes?.dr?.total ?? 2,
    move: v.system?.attributes?.move || 40,
    isPiloted: Boolean(actor.uuid) && v.system?.pilotUuid === actor.uuid,
    isAboard: Boolean(crewEntryOf(v, actor)),
    pilotName: v.getPilotActor?.()?.name || '',
    actor: v
  }));

  // A linked vehicle is reached by a button on its row and a chip beside Movement; the drive controls live on the vehicle.
  context.vehicleChip = context.aboard ? { uuid: context.aboard.vehicleUuid, name: context.aboard.name } : null;

  const ref = crawlerRef(actor);
  const owned = actor.getOwnedPersonalSpace();
  context.linkedSpaces = actor.getLinkedPersonalSpaces()
    .filter(s => s !== owned)
    .map(s => ({
      uuid: s.uuid,
      name: s.name,
      img: s.img || 'icons/svg/door-closed.svg',
      ownerName: resolveActorByUuid(s.system?.ownerUuid)?.name || '',
      extraOwned: s.system?.ownerUuid === ref,
      canView: canView(s)
    }));
  // Only the GM can take a space away from its owner; occupants Leave instead.
  context.canUnlinkOwnedSpace = Boolean(globalThis.game?.user?.isGM);

  const space = owned;
  if (!space) {
    context.personalSpace = null;
    return;
  }
  const sys = space.system || {};
  // Installed space upgrades are not stash items (the model's count excludes them)
  const stashCount = Number(sys.stashCount) || 0;
  const stashMax = Number(sys.effectiveStashCapacity ?? sys.stashCapacity) || 100;
  context.personalSpace = {
    id: space.id,
    uuid: space.uuid,
    name: space.name,
    img: space.img || 'icons/svg/door-closed.svg',
    rank: sys.rank,
    typeLabel: sys.typeLabel,
    defense: sys.effectiveDefenseRating || 10,
    stashCount,
    stashMax,
    stashPct: Math.min(100, Math.round((stashCount / stashMax) * 100)),
    restHours: longRestHours(sys.effectiveRestHoursReduction, sys.effectiveRestFloorHours),
    restHoursReduction: Number(sys.effectiveRestHoursReduction) || 0,
    wellRestedBonus: Number(sys.effectiveWellRestedBonus) || 1,
    trainingBonusHours: Number(sys.effectiveTrainingBonusHours) || 1,
    amenities: sys.details?.amenities || '',
    actor: space
  };
}
