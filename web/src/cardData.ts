import creaturesUrl from '../creatures.json?url';
import type { Creature, CreatureBuckets } from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isCreature(value: unknown): value is Creature {
  if (!isRecord(value)) return false;
  return typeof value.n === 'string'
    && typeof value.t === 'string'
    && (typeof value.p === 'string' || typeof value.p === 'number')
    && (typeof value.h === 'string' || typeof value.h === 'number')
    && typeof value.x === 'string'
    && typeof value.m === 'string'
    && (value.f === undefined || typeof value.f === 'boolean');
}

function isCreatureBuckets(value: unknown): value is CreatureBuckets {
  if (!isRecord(value)) return false;
  return Object.values(value).every(
    bucket => Array.isArray(bucket) && bucket.every(isCreature),
  );
}

export async function loadCreatures(): Promise<CreatureBuckets> {
  const response = await fetch(creaturesUrl);
  if (!response.ok) {
    throw new Error(`Card database request failed (${response.status})`);
  }

  const data: unknown = await response.json();
  if (!isCreatureBuckets(data)) {
    throw new Error('Card database has an invalid format');
  }
  return data;
}

export function getRandomCreature(
  creatures: CreatureBuckets,
  manaValue: number,
  includeFunny: boolean,
): Creature | null {
  const bucket = creatures[String(manaValue)] ?? [];
  const candidates = includeFunny ? bucket : bucket.filter(creature => !creature.f);
  if (candidates.length === 0) return null;
  return candidates[Math.floor(Math.random() * candidates.length)] ?? null;
}

export function scryfallImageUrl(name: string, version = 'normal'): string {
  return `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}&format=image&version=${version}`;
}
