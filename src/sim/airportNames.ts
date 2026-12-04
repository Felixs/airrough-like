import type { Random } from './random';

/** The longest Airport Name a Player can give; longer names are cut. */
export const AIRPORT_NAME_MAX = 32;

/** Made-up place names, built from a start and an end ("Ash" + "ford" = "Ashford"). */
const PLACE_START = [
  'Ash',
  'Bram',
  'Brook',
  'Cald',
  'Clay',
  'Crane',
  'Dun',
  'East',
  'Elm',
  'Fair',
  'Fern',
  'Glen',
  'Gold',
  'Hawk',
  'High',
  'Holm',
  'Iron',
  'Kings',
  'Lark',
  'Marsh',
  'Mill',
  'North',
  'Oak',
  'Red',
  'Ridge',
  'Rook',
  'Salt',
  'Silver',
  'Stone',
  'Thorn',
  'West',
  'Wind',
  'Wolf',
  'Wren',
] as const;
const PLACE_END = [
  'bay',
  'bridge',
  'brook',
  'by',
  'combe',
  'dale',
  'field',
  'ford',
  'gate',
  'ham',
  'haven',
  'hill',
  'holt',
  'hurst',
  'leigh',
  'mere',
  'moor',
  'mouth',
  'stead',
  'ton',
  'vale',
  'wick',
  'wood',
] as const;
/** Some places get a word in front ("Port Ashford", "Lake Elmdale"). */
const PLACE_PREFIX = ['Port', 'Lake', 'Fort', 'Mount', 'New', 'Upper', 'Lower', 'Saint'] as const;
const KIND = ['Airport', 'International', 'Regional', 'Airfield'] as const;

/** A made-up, airport-like name such as "Port Ashford Regional" or "Kingsdale International". */
export function randomAirportName(random: Random): string {
  const start = random.pick(PLACE_START);
  // a letter doubled at the seam ("Ashhaven", "Winddale") reads badly, so such an end is never picked
  const end = random.pick(PLACE_END.filter((e) => e[0] !== start.at(-1)!.toLowerCase()));
  let place = start + end;
  if (random.next() < 0.25) place = `${random.pick(PLACE_PREFIX)} ${place}`;
  return `${place} ${random.pick(KIND)}`;
}

/**
 * The Airport Name the Player typed, tidied up: spaces trimmed and collapsed, control characters dropped, at most
 * AIRPORT_NAME_MAX characters. Empty input gives `fallback` (the suggested name).
 */
export function cleanAirportName(text: string | null | undefined, fallback: string): string {
  const name = [
    ...(text ?? '')
      .replace(/[\p{Cc}\p{Cf}]/gu, '')
      .replace(/\s+/g, ' ')
      .trim(),
  ]
    .slice(0, AIRPORT_NAME_MAX)
    .join('')
    .trim();
  return name || fallback;
}
