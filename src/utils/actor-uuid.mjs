/**
 * Actor lookup by UUID. Unlinked token actors share their base actor's `id`, so `game.actors.get(id)`
 * returns the wrong actor (or none); the UUID is the identity. In v14 a token actor's `actor.uuid` is
 * `Scene.<id>.Token.<id>.Actor.<base id>`; the bare token UUID resolves to the TokenDocument, so unwrap `.actor`.
 * Imports nothing from documents so any module may use it without an import cycle.
 */
/**
 * Resolve an actor from an actor UUID (world actor or synthetic token actor).
 * @param {string} [uuid]
 * @returns {Actor|null}
 */
export function resolveActorByUuid(uuid) {
  if (!uuid || typeof uuid !== 'string') return null;
  let doc;
  try {
    doc = fromUuidSync(uuid);
  } catch {
    return null; // not a UUID (Foundry throws for strings it cannot parse)
  }
  if (!doc) return null;
  if (doc.documentName === 'Token') return doc.actor ?? null;
  return doc;
}

/**
 * The actor a stored record (an archived combat's crawler row, a metrics row, an XP award row) names. Such a row keeps
 * the actor's `uuid` and, on older rows, only its bare `actorId`. A row that has a UUID resolves by that UUID alone: when
 * the token or actor is gone the answer is null, never the world actor of the same id (an unlinked token's actor shares
 * it, so a write would land on the wrong document). A row with no UUID falls back to the world actor by id.
 * @param {{ actorUuid?: string, actorId?: string }} [row]
 * @returns {Actor|null}
 */
export function resolveRecordedActor({ actorUuid, actorId } = {}) {
  if (actorUuid) return resolveActorByUuid(actorUuid);
  return (actorId && globalThis.game?.actors?.get ? globalThis.game.actors.get(actorId) : null) ?? null;
}

/** True when both actors are the same actor by UUID (never by id, which unlinked tokens share). */
export function isSameActor(a, b) {
  return Boolean(a?.uuid) && a.uuid === b?.uuid;
}

/**
 * The canvas token whose actor has this UUID.
 * @param {Iterable<Token>} placeables
 * @param {string} uuid
 * @returns {Token|null}
 */
export function findTokenByActorUuid(placeables, uuid) {
  if (!uuid) return null;
  return Array.from(placeables || []).find(t => (t.actor?.uuid ?? t.document?.actor?.uuid) === uuid) || null;
}

/**
 * The actor a chat message speaks as. A token speaker resolves through the token (so an unlinked token
 * gives its own synthetic actor); otherwise the speaker's world actor.
 * @param {{ scene?: string, token?: string, actor?: string }} [speaker]
 * @returns {Actor|null}
 */
export function resolveSpeakerActor(speaker) {
  if (!speaker) return null;
  if (speaker.scene && speaker.token) {
    const tokenActor = resolveActorByUuid(`Scene.${speaker.scene}.Token.${speaker.token}`);
    if (tokenActor) return tokenActor;
  }
  return speaker.actor ? (game.actors?.get(speaker.actor) ?? null) : null;
}
