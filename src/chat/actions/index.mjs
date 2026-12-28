/**
 * Chat-card `data-action` dispatch table. Names are prefixed with `crawler` so they never
 * collide with core chat-log actions (e.g. `expandRoll`).
 */
import { handleApplyDamage } from './apply-damage.mjs';
import { handleApplyReflect } from './apply-reflect.mjs';
import { handleRollSpellDamage, handleRollItemDamage } from './roll-damage.mjs';
import { handleRollSpellAttack } from './roll-spell-attack.mjs';
import { handleRollEvade } from './roll-evade.mjs';
import { handleTriggerInterrupt, handleRetargetInterrupter, handleTakeHit } from './interrupts.mjs';
import { handleApplyHealing, handleApplyMana, handleApplyHoT, handleApplyManaOverTime } from './restore.mjs';
import { handleApplyBuff } from './apply-buff.mjs';
import { handleApplyItemBuff, handleRemoveItemBuff } from './apply-item-buff.mjs';
import { handleApplyCondition } from './apply-condition.mjs';
import { handleSafeFall } from './safe-fall.mjs';
import { handleChangeVictim, handleSwitchForm, handleRevertTransformation, handleRevealSecret, handleLandUnknownSecret, handleKeepSecret, handleChangeSecret } from './transformation.mjs';
import { handleCleanseDebuff, handleMendInjury, handleCureDebuff } from './cure.mjs';
import { handleGrantSkillRank, handleGrantStat } from './grant-progression.mjs';
import { handleDrawTable } from './draw-table.mjs';
import { handleCastSpell } from './cast-spell.mjs';
import { handleGeneratorRemoveSpawn, handleGeneratorSpawnOver, handleGeneratorSpawnAsk, handleGeneratorSkipAsk } from './generator-spawn.mjs';
import { handleMobStreamStop, handleMobStreamNext } from './mob-stream.mjs';
import { handleBacklotImport, handleBacklotImportHere } from './backlot-offer.mjs';
import { handleDismissAura } from './dismiss-aura.mjs';
import { handleDismissZone } from './dismiss-zone.mjs';
import { handlePlaceTemplate } from './place-template.mjs';
import { handleRollContest } from './roll-contest.mjs';
import { handleUndoDamage } from './undo-damage.mjs';
import { handleApplyAiFavorTally } from './ai-favor-tally.mjs';
import { handleRollMobLoot, handleHandOutBossLoot } from './fight-loot.mjs';
import { handleApplyEvadeInjury } from './evade-injuries.mjs';
import { handleGrindMapFind } from './grind-map-find.mjs';
import { handleForcedMove } from './forced-move.mjs';
import { handleGrindFloorTime } from './grind-floor-time.mjs';
import { handleHubRunScenario } from './hub-run-scenario.mjs';
import { handleFloorCollapseOffer } from './floor-collapse-offer.mjs';
import { handleTradeInterestPay } from './trade-interest.mjs';
import { handleUseAssist, handleApplyAssist, handleResolveCalledPlay } from './use-assist.mjs';
import { handleCameraPickRow, handleCameraAward, handleCameraChoice, handleCameraWithheld } from './cameras.mjs';
import { handleContestRoll, handleContestDrop, handleContestPropose } from './contest.mjs';
import { handlePartyCheckRoll, handlePartyCheckRemove, handlePartyCheckDifficulty } from './party-check.mjs';
import { handleTauntDeclared, handleResolveDeclared } from './declared-attacks.mjs';
import { handleLootBoxWatch } from './loot-box-watch.mjs';
import { handleDeityGift, handleDeityFallen, handleDeitySmiteChance, handleDeityInfidels } from './deity.mjs';
import {
  handleVehicleChoose, handleVehicleBoardAnyway, handleVehicleRamDamage, handleVehicleCollision,
  handleVehicleExplode, handleVehicleExplodeDismiss
} from './vehicle-check.mjs';
import { handlePatronOffer, handlePatronChoose } from './patron-offer.mjs';
import { handleChoosePetRole } from './pet-role.mjs';
import { handlePatronTransfer, handlePatronDeath, handlePatronEndDeity } from './patron-endings.mjs';
import { handlePatronGig } from './patron-gig.mjs';
import { handlePatronAudition, handlePatronPopularity, handlePatronSteady } from './patron-audition.mjs';
import { handleCheckOffer, handleApplyCheckReroll, handleCheckOutcomeEffect } from './check-offers.mjs';
import { handleAfterKillCheck } from './after-kill-check.mjs';
import { handleSetDifficulty, handleAskOpposed, handleAskEscalating, handleClearDifficulty } from './check-difficulty.mjs';
import { handleScatterDie } from './scatter-die.mjs';
import { handleReloadWeapon } from './reload-weapon.mjs';
import { handleExtraAttack } from './extra-attack.mjs';
import { handlePopularityChecklistUndo } from './popularity-checklist.mjs';
import { handlePopularityChecklistOpen } from './popularity-checklist-open.mjs';
import { handleMerchantTradeOpen } from './merchant-trade-open.mjs';
import { handleCreateClassCompanion } from './class-companion.mjs';
import { handleImbalanceDriftUndo } from './imbalance-drift-undo.mjs';
import { handleFanBoxAlertAward, handleFanBoxAlertDismiss } from './fan-box-alert.mjs';
import { handleHitVehicle, handleVehicleEvade } from './vehicle-combat.mjs';
import { handlePetThrown } from './pet-thrown.mjs';
import { handleObstacleButton } from './obstacle.mjs';
import { handleGiveBackControl } from './give-back-control.mjs';
import { handleNpcTable } from './npc-table.mjs';
import { handleShowDefinition } from './show-definition.mjs';
import { handleHungerCheck, handleHungerApply, handleThirstApply, handleAte, handleDrank } from './hunger-thirst.mjs';

export const CHAT_ACTIONS = Object.freeze({
  crawlerShowDefinition: handleShowDefinition,
  crawlerHungerCheck: handleHungerCheck,
  crawlerHungerApply: handleHungerApply,
  crawlerThirstApply: handleThirstApply,
  crawlerAte: handleAte,
  crawlerDrank: handleDrank,
  crawlerNpcTable: handleNpcTable,
  crawlerGiveBackControl: handleGiveBackControl,
  crawlerPetThrown: handlePetThrown,
  crawlerObstacleButton: handleObstacleButton,
  crawlerChoosePetRole: handleChoosePetRole,
  crawlerPatronOffer: handlePatronOffer,
  crawlerPatronChoose: handlePatronChoose,
  crawlerPatronTransfer: handlePatronTransfer,
  crawlerPatronDeath: handlePatronDeath,
  crawlerPatronEndDeity: handlePatronEndDeity,
  crawlerPatronAudition: handlePatronAudition,
  crawlerPatronGig: handlePatronGig,
  crawlerPatronPopularity: handlePatronPopularity,
  crawlerPatronSteady: handlePatronSteady,
  crawlerDeityGift: handleDeityGift,
  crawlerDeityFallen: handleDeityFallen,
  crawlerDeitySmiteChance: handleDeitySmiteChance,
  crawlerDeityInfidels: handleDeityInfidels,
  crawlerVehicleChoose: handleVehicleChoose,
  crawlerCheckOffer: handleCheckOffer,
  crawlerCheckOutcomeEffect: handleCheckOutcomeEffect,
  crawlerApplyCheckReroll: handleApplyCheckReroll,
  crawlerVehicleBoardAnyway: handleVehicleBoardAnyway,
  crawlerVehicleRamDamage: handleVehicleRamDamage,
  crawlerVehicleCollision: handleVehicleCollision,
  crawlerVehicleExplode: handleVehicleExplode,
  crawlerVehicleExplodeDismiss: handleVehicleExplodeDismiss,
  crawlerMobStreamStop: handleMobStreamStop,
  crawlerMobStreamNext: handleMobStreamNext,
  crawlerGeneratorRemoveSpawn: handleGeneratorRemoveSpawn,
  crawlerGeneratorSpawnOver: handleGeneratorSpawnOver,
  crawlerGeneratorSpawnAsk: handleGeneratorSpawnAsk,
  crawlerGeneratorSkipAsk: handleGeneratorSkipAsk,
  crawlerBacklotImport: handleBacklotImport,
  crawlerBacklotImportHere: handleBacklotImportHere,
  crawlerApplyDamage: handleApplyDamage,
  crawlerApplyReflect: handleApplyReflect,
  crawlerRollSpellAttack: handleRollSpellAttack,
  crawlerRollSpellDamage: handleRollSpellDamage,
  crawlerRollItemDamage: handleRollItemDamage,
  crawlerRollEvade: handleRollEvade,
  crawlerTriggerInterrupt: handleTriggerInterrupt,
  crawlerRetargetInterrupter: handleRetargetInterrupter,
  crawlerTakeHit: handleTakeHit,
  crawlerApplyHealing: handleApplyHealing,
  crawlerApplyMana: handleApplyMana,
  crawlerApplyHoT: handleApplyHoT,
  crawlerApplyManaOverTime: handleApplyManaOverTime,
  crawlerApplyBuff: handleApplyBuff,
  crawlerApplyItemBuff: handleApplyItemBuff,
  crawlerRemoveItemBuff: handleRemoveItemBuff,
  crawlerApplyCondition: handleApplyCondition,
  crawlerSafeFall: handleSafeFall,
  crawlerCleanseDebuff: handleCleanseDebuff,
  crawlerMendInjury: handleMendInjury,
  crawlerCureDebuff: handleCureDebuff,
  crawlerChangeVictim: handleChangeVictim,
  crawlerSwitchForm: handleSwitchForm,
  crawlerRevertTransformation: handleRevertTransformation,
  crawlerRevealSecret: handleRevealSecret,
  crawlerLandUnknownSecret: handleLandUnknownSecret,
  crawlerKeepSecret: handleKeepSecret,
  crawlerChangeSecret: handleChangeSecret,
  crawlerGrantSkillRank: handleGrantSkillRank,
  crawlerGrantStat: handleGrantStat,
  crawlerDrawTable: handleDrawTable,
  crawlerCastSpell: handleCastSpell,
  crawlerDismissAura: handleDismissAura,
  crawlerDismissArea: handleDismissZone,
  crawlerPlaceTemplate: handlePlaceTemplate,
  crawlerRollContest: handleRollContest,
  crawlerUndoDamage: handleUndoDamage,
  crawlerUseAssist: handleUseAssist,
  crawlerApplyAssist: handleApplyAssist,
  crawlerResolveCalledPlay: handleResolveCalledPlay,
  crawlerAfterKillCheck: handleAfterKillCheck,
  crawlerSetDifficulty: handleSetDifficulty,
  crawlerAskOpposed: handleAskOpposed,
  crawlerAskEscalating: handleAskEscalating,
  crawlerClearDifficulty: handleClearDifficulty,
  crawlerScatterDie: handleScatterDie,
  crawlerReloadWeapon: handleReloadWeapon,
  crawlerExtraAttack: handleExtraAttack,
  crawlerApplyAiFavorTally: handleApplyAiFavorTally,
  crawlerRollMobLoot: handleRollMobLoot,
  crawlerApplyEvadeInjury: handleApplyEvadeInjury,
  crawlerHandOutBossLoot: handleHandOutBossLoot,
  crawlerGrindMapFind: handleGrindMapFind,
  crawlerForcedMove: handleForcedMove,
  crawlerGrindFloorTime: handleGrindFloorTime,
  crawlerHubRunScenario: handleHubRunScenario,
  crawlerFloorCollapseOffer: handleFloorCollapseOffer,
  crawlerTradeInterestPay: handleTradeInterestPay,
  crawlerPopularityChecklistUndo: handlePopularityChecklistUndo,
  crawlerPopularityChecklistOpen: handlePopularityChecklistOpen,
  imbalanceDriftUndo: handleImbalanceDriftUndo,
  crawlerFanBoxAlertAward: handleFanBoxAlertAward,
  crawlerFanBoxAlertDismiss: handleFanBoxAlertDismiss,
  crawlerCameraPickRow: handleCameraPickRow,
  crawlerCameraAward: handleCameraAward,
  crawlerCameraChoice: handleCameraChoice,
  crawlerCameraWithheld: handleCameraWithheld,
  crawlerContestRoll: handleContestRoll,
  crawlerContestDrop: handleContestDrop,
  crawlerContestPropose: handleContestPropose,
  crawlerPartyCheckRoll: handlePartyCheckRoll,
  crawlerPartyCheckRemove: handlePartyCheckRemove,
  crawlerPartyCheckDifficulty: handlePartyCheckDifficulty,
  crawlerTauntDeclared: handleTauntDeclared,
  crawlerResolveDeclared: handleResolveDeclared,
  crawlerHitVehicle: handleHitVehicle,
  crawlerVehicleEvade: handleVehicleEvade,
  // 7.3c: the spec names it without the `crawler` prefix (no core chat-log action has this name)
  lootBoxWatch: handleLootBoxWatch,
  // The merchant's shop card: named without the `crawler` prefix (any user may press it)
  merchantTradeOpen: handleMerchantTradeOpen,
  // 12.25c: the Create button on a class-companion card
  crawlerCreateClassCompanion: handleCreateClassCompanion
});
