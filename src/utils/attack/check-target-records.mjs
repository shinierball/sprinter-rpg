/**
 * The targets a check card's record carries: each foe the roller aimed at, with the card's Difficulty and the per-target
 * bonus (0 when no row of the check depends on the target). The Difficulty strip and the foe list read them, so a Skill or
 * Stat Check at one foe, or at several with no per-target row, is Opposed by default and names its foes.
 * @param {object[]} results `rollCheckTargets`' `results`
 * @param {object[]} targetActors the roller's targets
 * @param {{ dc?: number|null }|null} stamp the Difficulty the card is born with
 * @returns {{ actorId: string, actorUuid?: string, name: string, dc: number|null, bonus: number }[]}
 */
export function checkTargetRecords(results, targetActors, stamp) {
  const dc = stamp?.dc ?? null;
  return targetActors.map((actor, i) => {
    const row = results[i];
    return { actorId: row?.actorId ?? actor.id, actorUuid: actor.uuid, name: row?.actorName ?? actor.name, dc, bonus: row?.bonus ?? 0 };
  });
}
