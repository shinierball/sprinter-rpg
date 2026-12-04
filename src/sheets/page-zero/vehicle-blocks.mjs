/**
 * The vehicle's page 0 blocks (core pp. 72-73): who it is, the Difficulties that follow from its speed, and who is aboard.
 * Each reads what the vehicle sheet's own context already holds (`drive`, `crew`, the identity option lists), so the
 * numbers match the Drive and Crew tabs.
 */

const selectedLabel = (options) => (options ?? []).find((o) => o.selected)?.label ?? '';

/** The name, portrait and a sub line: kind, size and the driver. A vehicle has no Move line; its Move is in the drive controls. */
export function vehicleIdentity(actor, context) {
  const drive = context.drive ?? {};
  const driver = drive.hasDriver ? `Driver: ${drive.driverName}` : 'No driver';
  return {
    identity: {
      name: actor.name,
      img: actor.img,
      sub: [selectedLabel(context.vehicleKindOptions), selectedLabel(context.sizeOptions), driver].filter(Boolean).join(' · '),
      fullTab: 'drive'
    }
  };
}

/** The read-only tiles the speed sets: to hit, the occupants' Evade Buff, boarding, and the ram's dice. */
export function vehicleDifficultiesBlock(drive) {
  return {
    vehicleDifficulties: {
      tiles: [
        { key: 'hit', label: 'To hit', value: String(drive.hit), note: `${drive.hitHeadOn} head-on` },
        { key: 'evade', label: 'Occupant Evade', value: `+${drive.evadeBuff}`, note: '' },
        { key: 'board', label: 'Boarding', value: drive.board ? `Dex ${drive.board}` : 'no check', note: '' },
        { key: 'ram', label: 'Ram', value: drive.ramDiceLabel, note: '' }
      ]
    }
  };
}

/** One row per occupant: name, role, the Driver and Rule Break badges. Managing the crew stays on the Crew tab. */
export function crewBlock(context) {
  const crew = context.crew ?? { aboard: 0, rows: [] };
  return {
    crew: {
      label: crew.seatsLabel ?? '',
      over: Boolean(crew.over),
      rows: crew.rows.map((row) => ({
        uuid: row.uuid,
        name: row.name,
        img: row.img,
        roleLabel: selectedLabel(row.roleOptions),
        isPilot: row.isPilot,
        ruleBreak: row.ruleBreak
      }))
    }
  };
}
