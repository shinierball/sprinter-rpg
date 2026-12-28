/**
 * src/content/specs/examples/index.mjs
 * The example content specs: the 3.4b coverage buffs
 * and debuffs plus the matrix examples, split by type. Three packs: `examples-items`, `examples-actors` and
 * `examples-tables`, built by build:packs and declared in system.json in the "Example Content" pack folder. The crawler
 * example is compiled by the tests only (see actors.mjs).
 *
 * This is the collector. `EXAMPLE_SETS` lists every set (sets.mjs metadata plus specs). The 3.4 files stay
 * where they are and register as sets `coverage` and `matrix`. A release set adds `<kind>/<set>.mjs` files (kind in
 * mobs, items, actors, tables, each exporting a frozen `SPECS`), one import and one `RELEASE_FILES` row here. Explicit
 * imports, no filesystem glob: the runtime examples provider imports this module in the browser.
 */
import { COVERAGE_SPECS } from './coverage.mjs';
import { EXAMPLE_EFFECT_SPECS } from './effects.mjs';
import { EXAMPLE_SKILL_SPECS } from './skills.mjs';
import { EXAMPLE_SPELL_SPECS } from './spells.mjs';
import { EXAMPLE_GEAR_SPECS } from './gear.mjs';
import { EXAMPLE_LOOT_SPECS } from './loot.mjs';
import { EXAMPLE_IDENTITY_SPECS } from './identity.mjs';
import { EXAMPLE_ACTOR_SPECS as MATRIX_ACTOR_SPECS } from './actors.mjs';
import { EXAMPLE_TABLE_SPECS as MATRIX_TABLE_SPECS } from './tables.mjs';
import { EXAMPLE_SET_META } from './sets.mjs';
import { stampSpec } from '../../../utils/content-source.mjs';
import { authorshipFor } from '../authorship.mjs';
import { SPECS as attackProfilesMobs } from './mobs/attack-profiles.mjs';
import { SPECS as racingItems } from './items/racing-and-chasing.mjs';
import { SPECS as creatorRowsItems } from './items/creator-rows.mjs';
import { SPECS as plainLabelsItems } from './items/plain-labels.mjs';
import { SPECS as plainLabelsMobs } from './mobs/plain-labels.mjs';
import { SPECS as usedUpItems } from './items/used-up.mjs';
import { SPECS as secondTakesItems } from './items/second-takes.mjs';
import { SPECS as bottleServiceItems } from './items/bottle-service.mjs';
import { SPECS as locationShootItems } from './items/location-shoot.mjs';
import { SPECS as signatureMovesItems } from './items/signature-moves.mjs';
import { SPECS as sideEffectsMayIncludeItems } from './items/side-effects-may-include.mjs';
import { SPECS as baseSkillsItems } from './items/base-skills.mjs';
import { SPECS as baseSetItems } from './items/base-set.mjs';
import { SPECS as craftingItems } from './items/crafting.mjs';
import { SPECS as craftingActors } from './actors/crafting.mjs';
import { SPECS as lootBoxesItems } from './items/loot-boxes.mjs';
import { SPECS as lootBoxesTables } from './tables/loot-boxes.mjs';
import { SPECS as vehiclesItems } from './items/vehicles.mjs';
import { SPECS as vehiclesActors } from './actors/vehicles.mjs';
import { SPECS as offlineModeItems } from './items/offline-mode.mjs';
import { SPECS as finalCreditsItems } from './items/final-credits.mjs';
import { SPECS as floorStartsActors } from './actors/floor-starts.mjs';
import { SPECS as contractClausesItems } from './items/contract-clauses.mjs';
import { SPECS as contractClausesMobs } from './mobs/contract-clauses.mjs';
import { SPECS as greenRoomActors } from './actors/green-room.mjs';
import { SPECS as greenRoomItems } from './items/green-room.mjs';
import { SPECS as weaponWorkshopItems } from './items/weapon-workshop.mjs';
import { SPECS as finePrintItems } from './items/fine-print.mjs';
import { SPECS as networkNotesItems } from './items/network-notes.mjs';
import { SPECS as openPlanItems } from './items/open-plan.mjs';
import { SPECS as openPlanActors } from './actors/open-plan.mjs';
import { SPECS as primeTimePantheonItems } from './items/prime-time-pantheon.mjs';
import { SPECS as primeTimePantheonMobs } from './mobs/prime-time-pantheon.mjs';
import { SPECS as craftServicesItems } from './items/craft-services.mjs';
import { SPECS as secondUnitItems } from './items/second-unit.mjs';
import { SPECS as dressCodeItems } from './items/dress-code.mjs';
import { SPECS as wardrobeDepartmentItems } from './items/wardrobe-department.mjs';
import { SPECS as groupProjectItems } from './items/group-project.mjs';
import { SPECS as refillStationItems } from './items/refill-station.mjs';
import { SPECS as technicalDifficultiesItems } from './items/technical-difficulties.mjs';
import { SPECS as technicalDifficultiesMobs } from './mobs/technical-difficulties.mjs';
import { SPECS as fanMailItems } from './items/fan-mail.mjs';
import { SPECS as recipeBindersItems } from './items/recipe-binders.mjs';
import { SPECS as loyaltyProgramItems } from './items/loyalty-program.mjs';
import { SPECS as bossMapsItems } from './items/boss-maps.mjs';
import { SPECS as propDepartmentItems } from './items/prop-department.mjs';
import { SPECS as propDepartmentMobs } from './mobs/prop-department.mjs';
import { SPECS as racingMobs } from './mobs/racing-and-chasing.mjs';
import { SPECS as racingTables } from './tables/racing-and-chasing.mjs';
import { SPECS as backlotGrindTables } from './tables/backlot-grind.mjs';
import { SPECS as animalSegmentItems } from './items/animal-segment.mjs';
import { SPECS as animalSegmentActors } from './actors/animal-segment.mjs';
import { SPECS as prizeShelfActors } from './actors/prize-shelf.mjs';
import { SPECS as carryOnActors } from './actors/carry-on.mjs';
import { SPECS as creatureFeatureItems } from './items/creature-feature.mjs';
import { SPECS as creatureFeatureMobs } from './mobs/creature-feature.mjs';
import { SPECS as stageHandsItems } from './items/stage-hands.mjs';
import { SPECS as scenicRouteItems } from './items/scenic-route.mjs';
import { SPECS as snackBreakItems } from './items/snack-break.mjs';
import { SPECS as hitYourMarkItems } from './items/hit-your-mark.mjs';
import { SPECS as appraisalSegmentItems } from './items/appraisal-segment.mjs';
import { SPECS as giftShopItems } from './items/gift-shop.mjs';
import { SPECS as giftShopActors } from './actors/gift-shop.mjs';
import { SPECS as popUpShopItems } from './items/pop-up-shop.mjs';
import { SPECS as popUpShopActors } from './actors/pop-up-shop.mjs';
import { SPECS as backstagePassItems } from './items/backstage-pass.mjs';
import { SPECS as backstagePassMobs } from './mobs/backstage-pass.mjs';
import { SPECS as backstagePassActors } from './actors/backstage-pass.mjs';
import { SPECS as costumeChangeItems } from './items/costume-change.mjs';
import { SPECS as costumeChangeMobs } from './mobs/costume-change.mjs';
import { SPECS as costumeChangeActors } from './actors/costume-change.mjs';
import { SPECS as hotSetItems } from './items/hot-set.mjs';
import { SPECS as weaponBenchItems } from './items/weapon-bench.mjs';
import { SPECS as bottomlessRefillsItems } from './items/bottomless-refills.mjs';
import { SPECS as aftershockItems } from './items/aftershock.mjs';
import { SPECS as crowdBarrierItems } from './items/crowd-barrier.mjs';
import { SPECS as healDiceItems } from './items/heal-dice.mjs';
import { SPECS as stageFrightItems } from './items/stage-fright.mjs';
import { SPECS as safetyNetItems } from './items/safety-net.mjs';
import { SPECS as secondWindItems } from './items/second-wind.mjs';
import { SPECS as encoreItems } from './items/encore.mjs';
import { SPECS as frontRowItems } from './items/front-row.mjs';
import { SPECS as luckyNumbersItems } from './items/lucky-numbers.mjs';
import { SPECS as propSwordItems } from './items/prop-sword.mjs';
import { SPECS as cuttingRoomItems } from './items/cutting-room.mjs';
import { SPECS as slowDripItems } from './items/slow-drip.mjs';
import { SPECS as restStopItems } from './items/rest-stop.mjs';
import { SPECS as bookGapsItems } from './items/book-gaps.mjs';
import { SPECS as gemCounterItems } from './items/gem-counter.mjs';
import { SPECS as propBenchItems } from './items/prop-bench.mjs';
import { SPECS as fittingRoomItems } from './items/fitting-room.mjs';
import { SPECS as ringSideItems } from './items/ring-side.mjs';
import { SPECS as rehearsalRoomItems } from './items/rehearsal-room.mjs';
import { SPECS as rehearsalRoomMobs } from './mobs/rehearsal-room.mjs';
import { SPECS as upfrontsItems } from './items/upfronts.mjs';
import { SPECS as spokesmodelEnsembleItems } from './items/spokesmodel-ensemble.mjs';
import { SPECS as handsOnItems } from './items/hands-on.mjs';
import { SPECS as boomOperatorItems } from './items/boom-operator.mjs';
import { SPECS as boomOperatorMobs } from './mobs/boom-operator.mjs';
import { SPECS as castingCallMobs } from './mobs/casting-call.mjs';
import { SPECS as sureThingMobs } from './mobs/sure-thing.mjs';
import { SPECS as waiverSeasonItems } from './items/waiver-season.mjs';
import { SPECS as waiverSeasonMobs } from './mobs/waiver-season.mjs';
import { SPECS as scaleModelItems } from './items/scale-model.mjs';
import { SPECS as wildCardItems } from './items/wild-card.mjs';
import { SPECS as wildCardMobs } from './mobs/wild-card.mjs';
import { SPECS as secondSeasonActors } from './actors/second-season.mjs';
import { SPECS as lastCallItems } from './items/last-call.mjs';
import { SPECS as lastCallActors } from './actors/last-call.mjs';
import { SPECS as lastCallMobs } from './mobs/last-call.mjs';
import { SPECS as lastCallJournals } from './journals/last-call.mjs';
import { SPECS as ratingsSlumpItems } from './items/ratings-slump.mjs';
import { SPECS as ratingsSlumpMobs } from './mobs/ratings-slump.mjs';
import { SPECS as warmUpActItems } from './items/warm-up-act.mjs';
import { SPECS as warmUpActMobs } from './mobs/warm-up-act.mjs';
import { SPECS as stagehandsLockerItems } from './items/stagehands-locker.mjs';
import { SPECS as movingPartsItems } from './items/moving-parts.mjs';
import { SPECS as balanceCheckActors } from './actors/balance-check.mjs';
import { SPECS as balanceCheckMobs } from './mobs/balance-check.mjs';
import { SPECS as pawnCounterItems } from './items/pawn-counter.mjs';
import { SPECS as lostPropertyItems } from './items/lost-property.mjs';
import { SPECS as lostPropertyMobs } from './mobs/lost-property.mjs';
import { SPECS as plusOneItems } from './items/plus-one.mjs';
import { SPECS as plusOneActors } from './actors/plus-one.mjs';
import { SPECS as slidingScaleItems } from './items/sliding-scale.mjs';
import { SPECS as termsApplyItems } from './items/terms-apply.mjs';
import { SPECS as happyHourItems } from './items/happy-hour.mjs';
import { SPECS as advancedOptionsItems } from './items/advanced-options.mjs';
import { SPECS as overtimePayItems } from './items/overtime-pay.mjs';
import { SPECS as setDressingItems } from './items/set-dressing.mjs';
import { SPECS as trophyCaseItems } from './items/trophy-case.mjs';
import { SPECS as nightMarketItems } from './items/night-market.mjs';
import { SPECS as nightMarketActors } from './actors/night-market.mjs';
import { SPECS as nightMarketMobs } from './mobs/night-market.mjs';
import { SPECS as nightMarketTables } from './tables/night-market.mjs';
import { SPECS as nightMarketJournals } from './journals/night-market.mjs';
import { SPECS as backlotTourItems } from './items/backlot-tour.mjs';
import { SPECS as backlotTourActors } from './actors/backlot-tour.mjs';
import { SPECS as backlotTourMobs } from './mobs/backlot-tour.mjs';
import { SPECS as backlotTourScenes } from './scenes/backlot-tour.mjs';
import { SPECS as backlotTourGuides } from './guides/backlot-tour.mjs';
import { SPECS as lastMinuteMobs } from './mobs/last-minute.mjs';
import { SPECS as backlotTourAdventures } from './adventures/backlot-tour.mjs';

export { COVERAGE_SPECS } from './coverage.mjs';
export { EXAMPLE_EFFECT_SPECS } from './effects.mjs';
export { EXAMPLE_SKILL_SPECS } from './skills.mjs';
export { EXAMPLE_SPELL_SPECS } from './spells.mjs';
export { EXAMPLE_GEAR_SPECS } from './gear.mjs';
export { EXAMPLE_LOOT_SPECS } from './loot.mjs';
export { EXAMPLE_IDENTITY_SPECS } from './identity.mjs';

/** Release-set kind files: `{ set, kind, specs }`, one row per kind file. */
const RELEASE_FILES = Object.freeze([
  { set: 'attack-profiles', kind: 'mobs', specs: attackProfilesMobs },
  { set: 'racing-and-chasing', kind: 'items', specs: racingItems },
  { set: 'racing-and-chasing', kind: 'mobs', specs: racingMobs },
  { set: 'racing-and-chasing', kind: 'tables', specs: racingTables },
  { set: 'creator-rows', kind: 'items', specs: creatorRowsItems },
  { set: 'plain-labels', kind: 'items', specs: plainLabelsItems },
  { set: 'plain-labels', kind: 'mobs', specs: plainLabelsMobs },
  { set: 'used-up', kind: 'items', specs: usedUpItems },
  { set: 'second-takes', kind: 'items', specs: secondTakesItems },
  { set: 'base-skills', kind: 'items', specs: baseSkillsItems },
  { set: 'base-set', kind: 'items', specs: baseSetItems },
  { set: 'crafting', kind: 'items', specs: craftingItems },
  { set: 'crafting', kind: 'actors', specs: craftingActors },
  { set: 'loot-boxes', kind: 'items', specs: lootBoxesItems },
  { set: 'loot-boxes', kind: 'tables', specs: lootBoxesTables },
  { set: 'vehicles', kind: 'items', specs: vehiclesItems },
  { set: 'vehicles', kind: 'actors', specs: vehiclesActors },
  { set: 'offline-mode', kind: 'items', specs: offlineModeItems },
  { set: 'final-credits', kind: 'items', specs: finalCreditsItems },
  { set: 'floor-starts', kind: 'actors', specs: floorStartsActors },
  { set: 'contract-clauses', kind: 'items', specs: contractClausesItems },
  { set: 'contract-clauses', kind: 'mobs', specs: contractClausesMobs },
  { set: 'fine-print', kind: 'items', specs: finePrintItems },
  { set: 'network-notes', kind: 'items', specs: networkNotesItems },
  { set: 'open-plan', kind: 'items', specs: openPlanItems },
  { set: 'open-plan', kind: 'actors', specs: openPlanActors },
  { set: 'prime-time-pantheon', kind: 'items', specs: primeTimePantheonItems },
  { set: 'prime-time-pantheon', kind: 'mobs', specs: primeTimePantheonMobs },
  { set: 'green-room', kind: 'items', specs: greenRoomItems },
  { set: 'green-room', kind: 'actors', specs: greenRoomActors },
  { set: 'weapon-workshop', kind: 'items', specs: weaponWorkshopItems },
  { set: 'technical-difficulties', kind: 'items', specs: technicalDifficultiesItems },
  { set: 'technical-difficulties', kind: 'mobs', specs: technicalDifficultiesMobs },
  { set: 'animal-segment', kind: 'items', specs: animalSegmentItems },
  { set: 'animal-segment', kind: 'actors', specs: animalSegmentActors },
  { set: 'fan-mail', kind: 'items', specs: fanMailItems },
  { set: 'recipe-binders', kind: 'items', specs: recipeBindersItems },
  { set: 'craft-services', kind: 'items', specs: craftServicesItems },
  { set: 'boss-maps', kind: 'items', specs: bossMapsItems },
  { set: 'prop-department', kind: 'items', specs: propDepartmentItems },
  { set: 'prop-department', kind: 'mobs', specs: propDepartmentMobs },
  { set: 'bottle-service', kind: 'items', specs: bottleServiceItems },
  { set: 'location-shoot', kind: 'items', specs: locationShootItems },
  { set: 'signature-moves', kind: 'items', specs: signatureMovesItems },
  { set: 'side-effects-may-include', kind: 'items', specs: sideEffectsMayIncludeItems },
  { set: 'creature-feature', kind: 'items', specs: creatureFeatureItems },
  { set: 'creature-feature', kind: 'mobs', specs: creatureFeatureMobs },
  { set: 'second-unit', kind: 'items', specs: secondUnitItems },
  { set: 'dress-code', kind: 'items', specs: dressCodeItems },
  { set: 'wardrobe-department', kind: 'items', specs: wardrobeDepartmentItems },
  { set: 'group-project', kind: 'items', specs: groupProjectItems },
  { set: 'refill-station', kind: 'items', specs: refillStationItems },
  { set: 'backlot-grind', kind: 'tables', specs: backlotGrindTables },
  { set: 'prize-shelf', kind: 'actors', specs: prizeShelfActors },
  { set: 'stage-hands', kind: 'items', specs: stageHandsItems },
  { set: 'scenic-route', kind: 'items', specs: scenicRouteItems },
  { set: 'terms-apply', kind: 'items', specs: termsApplyItems },
  { set: 'carry-on', kind: 'actors', specs: carryOnActors },
  { set: 'happy-hour', kind: 'items', specs: happyHourItems },
  { set: 'advanced-options', kind: 'items', specs: advancedOptionsItems },
  { set: 'overtime-pay', kind: 'items', specs: overtimePayItems },
  { set: 'set-dressing', kind: 'items', specs: setDressingItems },
  { set: 'snack-break', kind: 'items', specs: snackBreakItems },
  { set: 'hit-your-mark', kind: 'items', specs: hitYourMarkItems },
  { set: 'gift-shop', kind: 'items', specs: giftShopItems },
  { set: 'gift-shop', kind: 'actors', specs: giftShopActors },
  { set: 'loyalty-program', kind: 'items', specs: loyaltyProgramItems },
  { set: 'backstage-pass', kind: 'items', specs: backstagePassItems },
  { set: 'backstage-pass', kind: 'mobs', specs: backstagePassMobs },
  { set: 'backstage-pass', kind: 'actors', specs: backstagePassActors },
  { set: 'appraisal-segment', kind: 'items', specs: appraisalSegmentItems },
  { set: 'pop-up-shop', kind: 'items', specs: popUpShopItems },
  { set: 'pop-up-shop', kind: 'actors', specs: popUpShopActors },
  { set: 'costume-change', kind: 'items', specs: costumeChangeItems },
  { set: 'costume-change', kind: 'mobs', specs: costumeChangeMobs },
  { set: 'costume-change', kind: 'actors', specs: costumeChangeActors },
  { set: 'hot-set', kind: 'items', specs: hotSetItems },
  { set: 'weapon-bench', kind: 'items', specs: weaponBenchItems },
  { set: 'bottomless-refills', kind: 'items', specs: bottomlessRefillsItems },
  { set: 'aftershock', kind: 'items', specs: aftershockItems },
  { set: 'crowd-barrier', kind: 'items', specs: crowdBarrierItems },
  { set: 'heal-dice', kind: 'items', specs: healDiceItems },
  { set: 'stage-fright', kind: 'items', specs: stageFrightItems },
  { set: 'safety-net', kind: 'items', specs: safetyNetItems },
  { set: 'second-wind', kind: 'items', specs: secondWindItems },
  { set: 'encore', kind: 'items', specs: encoreItems },
  { set: 'front-row', kind: 'items', specs: frontRowItems },
  { set: 'lucky-numbers', kind: 'items', specs: luckyNumbersItems },
  { set: 'prop-sword', kind: 'items', specs: propSwordItems },
  { set: 'cutting-room', kind: 'items', specs: cuttingRoomItems },
  { set: 'trophy-case', kind: 'items', specs: trophyCaseItems },
  { set: 'slow-drip', kind: 'items', specs: slowDripItems },
  { set: 'sliding-scale', kind: 'items', specs: slidingScaleItems },
  { set: 'pawn-counter', kind: 'items', specs: pawnCounterItems },
  { set: 'lost-property', kind: 'items', specs: lostPropertyItems },
  { set: 'lost-property', kind: 'mobs', specs: lostPropertyMobs },
  { set: 'plus-one', kind: 'items', specs: plusOneItems },
  { set: 'plus-one', kind: 'actors', specs: plusOneActors },
  { set: 'rest-stop', kind: 'items', specs: restStopItems },
  { set: 'gem-counter', kind: 'items', specs: gemCounterItems },
  { set: 'book-gaps', kind: 'items', specs: bookGapsItems },
  { set: 'prop-bench', kind: 'items', specs: propBenchItems },
  { set: 'fitting-room', kind: 'items', specs: fittingRoomItems },
  { set: 'ring-side', kind: 'items', specs: ringSideItems },
  { set: 'rehearsal-room', kind: 'items', specs: rehearsalRoomItems },
  { set: 'rehearsal-room', kind: 'mobs', specs: rehearsalRoomMobs },
  { set: 'upfronts', kind: 'items', specs: upfrontsItems },
  { set: 'spokesmodel-ensemble', kind: 'items', specs: spokesmodelEnsembleItems },
  { set: 'balance-check', kind: 'actors', specs: balanceCheckActors },
  { set: 'balance-check', kind: 'mobs', specs: balanceCheckMobs },
  { set: 'hands-on', kind: 'items', specs: handsOnItems },
  { set: 'boom-operator', kind: 'items', specs: boomOperatorItems },
  { set: 'boom-operator', kind: 'mobs', specs: boomOperatorMobs },
  { set: 'stagehands-locker', kind: 'items', specs: stagehandsLockerItems },
  { set: 'moving-parts', kind: 'items', specs: movingPartsItems },
  { set: 'night-market', kind: 'items', specs: nightMarketItems },
  { set: 'night-market', kind: 'actors', specs: nightMarketActors },
  { set: 'night-market', kind: 'mobs', specs: nightMarketMobs },
  { set: 'night-market', kind: 'tables', specs: nightMarketTables },
  { set: 'night-market', kind: 'journals', specs: nightMarketJournals },
  { set: 'casting-call', kind: 'mobs', specs: castingCallMobs },
  { set: 'sure-thing', kind: 'mobs', specs: sureThingMobs },
  { set: 'scale-model', kind: 'items', specs: scaleModelItems },
  { set: 'wild-card', kind: 'items', specs: wildCardItems },
  { set: 'wild-card', kind: 'mobs', specs: wildCardMobs },
  { set: 'second-season', kind: 'actors', specs: secondSeasonActors },
  { set: 'last-call', kind: 'items', specs: lastCallItems },
  { set: 'last-call', kind: 'actors', specs: lastCallActors },
  { set: 'last-call', kind: 'mobs', specs: lastCallMobs },
  { set: 'last-call', kind: 'journals', specs: lastCallJournals },
  { set: 'ratings-slump', kind: 'items', specs: ratingsSlumpItems },
  { set: 'ratings-slump', kind: 'mobs', specs: ratingsSlumpMobs },
  { set: 'warm-up-act', kind: 'items', specs: warmUpActItems },
  { set: 'warm-up-act', kind: 'mobs', specs: warmUpActMobs },
  { set: 'backlot-tour', kind: 'items', specs: backlotTourItems },
  { set: 'backlot-tour', kind: 'actors', specs: backlotTourActors },
  { set: 'backlot-tour', kind: 'mobs', specs: backlotTourMobs },
  { set: 'backlot-tour', kind: 'scenes', specs: backlotTourScenes },
  { set: 'backlot-tour', kind: 'guides', specs: backlotTourGuides },
  { set: 'backlot-tour', kind: 'adventures', specs: backlotTourAdventures },
  { set: 'waiver-season', kind: 'items', specs: waiverSeasonItems },
  { set: 'waiver-season', kind: 'mobs', specs: waiverSeasonMobs },
  { set: 'last-minute', kind: 'mobs', specs: lastMinuteMobs }
]);

/** Kind order inside a set's `specs`: referenced documents come first. The `scenes`, `guides` (journals) and `adventures` kinds (10.100c) ship only inside an Adventure pack, so they are not here and not in a pack's kinds. `mobs` are Actors (the examples-actors pack); `journals` are the neighborhoods and quests (the examples-journals pack). */
const KIND_ORDER = Object.freeze(['items', 'actors', 'mobs', 'tables', 'journals']);

/** The 3.4 documents of the two legacy sets, by kind. */
const LEGACY_KINDS = Object.freeze({
  coverage: { items: COVERAGE_SPECS },
  matrix: {
    items: [...EXAMPLE_EFFECT_SPECS, ...EXAMPLE_SKILL_SPECS, ...EXAMPLE_SPELL_SPECS, ...EXAMPLE_GEAR_SPECS, ...EXAMPLE_LOOT_SPECS, ...EXAMPLE_IDENTITY_SPECS],
    actors: MATRIX_ACTOR_SPECS,
    tables: MATRIX_TABLE_SPECS
  }
});

/** The shiny source stamp (7.7c, with the 7.16 authorship: the set's, or the ledger's for a named `_id`) on every spec of a set and on each embedded item without a stamp of its own. The spec files stay as they are. */
function kindsOf(id, authorship) {
  const stamp = { theme: 'shiny', set: id };
  const kinds = { items: [], actors: [], mobs: [], tables: [], journals: [], scenes: [], guides: [], adventures: [] };
  for (const [kind, specs] of Object.entries(LEGACY_KINDS[id] ?? {})) kinds[kind] = [...specs];
  for (const file of RELEASE_FILES.filter((f) => f.set === id)) kinds[file.kind].push(...file.specs);
  return Object.freeze(Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, Object.freeze(v.map((spec) => stampSpec(spec, { ...stamp, authorship: authorshipFor(spec._id, authorship) })))])));
}

/** Every example set: the metadata plus `kinds` (specs by kind) and `specs` (all kinds, in KIND_ORDER). */
export const EXAMPLE_SETS = Object.freeze(EXAMPLE_SET_META.map((meta) => {
  const kinds = kindsOf(meta.id, meta.authorship);
  return Object.freeze({ ...meta, kinds, specs: Object.freeze(KIND_ORDER.flatMap((k) => kinds[k])) });
}));

/** Every example Item spec (the examples-items pack). Referenced documents come before the ones that reference them. */
export const EXAMPLE_ITEM_SPECS = Object.freeze(EXAMPLE_SETS.flatMap((s) => s.kinds.items));

/** Every example Actor spec (the examples-actors pack): each set's actors, then its mobs. */
export const EXAMPLE_ACTOR_SPECS = Object.freeze(EXAMPLE_SETS.flatMap((s) => [...s.kinds.actors, ...s.kinds.mobs]));

/** Every example RollTable spec (the examples-tables pack). */
export const EXAMPLE_TABLE_SPECS = Object.freeze(EXAMPLE_SETS.flatMap((s) => s.kinds.tables));

/** Every example Adventure spec (the examples-backlot pack): the scenes, guide and actors an Adventure carries are named by it. */
export const EXAMPLE_ADVENTURE_SPECS = Object.freeze(EXAMPLE_SETS.flatMap((s) => s.kinds.adventures));

/** Every example neighborhood and quest spec (the examples-journals pack). */
export const EXAMPLE_JOURNAL_SPECS = Object.freeze(EXAMPLE_SETS.flatMap((s) => s.kinds.journals));

const PACK_KINDS = Object.freeze({ 'examples-items': ['items'], 'examples-actors': ['actors', 'mobs'], 'examples-tables': ['tables'], 'examples-journals': ['journals'], 'examples-backlot': ['adventures'] });

/**
 * The sets that have documents in an examples pack, for the `build:packs` compendium folders.
 * @param {string} pack examples-items | examples-actors | examples-tables | examples-journals
 * @returns {Array<{ id: string, label: string, release: string|null, sort: number, ids: string[] }>}
 */
export function examplePackSets(pack) {
  const kinds = PACK_KINDS[pack] ?? [];
  const out = [];
  EXAMPLE_SETS.forEach((set, index) => {
    const ids = kinds.flatMap((k) => set.kinds[k]).map((s) => s._id);
    if (ids.length) out.push({ id: set.id, label: set.label, release: set.release, sort: (index + 1) * 100000, ids });
  });
  return out;
}
