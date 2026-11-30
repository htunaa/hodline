// Talent cards: after every boss wave in endless, three cards are offered and
// the player takes one. Each changes the rest of the run: one kind of tower a
// lot better, or the economy, or the walls.
//
// Agreed 2026-10-29 from a player's idea, built 2026-11-30 ("after every
// boss", the owner's call). Not meta-progression: nothing carries between runs,
// so ranked play stays a test of the run itself. The offer comes from the run's
// seed and the wave, so everyone on the same map is offered the same cards and
// a Season stays fair; the pick is a recorded action the server replays.

import { SplitMix64 } from './map'
import type { TowerKind } from './config'

export type CardId =
  | 'inferno'
  | 'deepfreeze'
  | 'overload'
  | 'siege'
  | 'dragonlance'
  | 'volley'
  | 'heavyshot'
  | 'banner'
  | 'warchest'
  | 'tax'
  | 'walls'
  | 'masons'
  | 'witchhunter'
  | 'sharpened'

/**
 * What each card does. A card taken is never offered again (the owner's call,
 * 2026-11-30), so each works once. The numbers are read by the engine where the thing they change
 * happens; the words for them are in strings.ts as card.<id> and card.<id>_d.
 */
export const CARD = {
  /** Flame: a burning enemy's death blast. */
  inferno: { kind: 'flame', burst: 1.5 },
  /** Frost: slows harder and reaches further. */
  deepfreeze: { kind: 'frost', slow: 0.8, range: 1.2 },
  /** Tesla: the chain jumps further and hits harder. */
  overload: { kind: 'tesla', chain: 2, damage: 1.2 },
  /** Mortar: wider blast, and the crack in the armour lasts twice as long. */
  siege: { kind: 'mortar', splash: 1.3, shred: 2 },
  /** Lance: far more against bosses and shamans. */
  dragonlance: { kind: 'lance', vsBig: 1.6 },
  /** Ballista: fires faster. */
  volley: { kind: 'ballista', rate: 0.75 },
  /** Cannon: harder and wider. */
  heavyshot: { kind: 'cannon', damage: 1.3, splash: 1.2 },
  /** Beacon: a stronger boost over more ground. */
  banner: { kind: 'beacon', buff: 0.1, range: 1.25 },
  /** Gold now: base plus a share for every wave reached. */
  warchest: { gold: 150, perWave: 25 },
  /** Every kill pays more from now on. */
  tax: { gold: 1.2 },
  /** Lives back, never above the start. */
  walls: { lives: 3 },
  /** Upgrades cost less from now on. */
  masons: { upgrade: 0.85 },
  /** Every tower hits shamans much harder. */
  witchhunter: { vsHealer: 2 },
  /** Every tower ignores part of the armour. */
  sharpened: { armor: 0.7 },
} as const

export const CARD_IDS = Object.keys(CARD) as CardId[]

/** The tower a card is about, if it is about one: its picture on the card. */
export const cardKind = (id: CardId): TowerKind | null => ('kind' in CARD[id] ? (CARD[id] as { kind: TowerKind }).kind : null)

/** How many cards are offered after a boss wave. */
export const OFFER = 3

/**
 * The cards offered after `wave` on the map of `seed`: three different ones,
 * none already `taken`. The same for everyone who took the same cards before.
 */
export function offerCards(seed: bigint, wave: number, taken: readonly CardId[] = []): CardId[] {
  const rng = new SplitMix64(seed ^ (BigInt(wave) * 0x9e3779b97f4a7c15n))
  const pool = CARD_IDS.filter((id) => !taken.includes(id))
  const out: CardId[] = []
  while (out.length < OFFER && pool.length) out.push(pool.splice(rng.bound(pool.length), 1)[0])
  return out
}

/** Offered after every boss wave in endless. */
export const offersAfter = (wave: number) => wave > 0 && wave % 10 === 0

/**
 * A plain choice, for the bots in tools/ (they must pick, or the run waits
 * forever): the card for the kind of tower there is most of, if one is
 * offered, else the first general card in a fixed order of usefulness.
 */
export function suggestCard(offer: CardId[], towers: Partial<Record<TowerKind, number>>): CardId {
  const forKind = offer
    .filter((id) => cardKind(id) && (towers[cardKind(id)!] ?? 0) > 0)
    .sort((a, b) => (towers[cardKind(b)!] ?? 0) - (towers[cardKind(a)!] ?? 0))
  if (forKind.length) return forKind[0]
  const order: CardId[] = ['sharpened', 'tax', 'masons', 'witchhunter', 'warchest', 'walls']
  return order.find((id) => offer.includes(id)) ?? offer[0]
}
