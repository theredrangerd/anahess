// Chess.com's game-list API doesn't include player country, so it's a
// separate per-player profile lookup — cached forever in IndexedDB (a
// player's country essentially never changes, and this is a personal
// single-user tool), so it costs at most one request per opponent ever seen.
import { getItem, setItem, STORES } from './db'

const PROFILE_BASE_URL = 'https://api.chess.com/pub/player'

/** Converts a two-letter ISO country code into its flag emoji via Unicode regional indicator symbols. */
export function countryCodeToFlag(code: string): string {
  return [...code.toUpperCase()]
    .map((letter) => String.fromCodePoint(127397 + letter.charCodeAt(0)))
    .join('')
}

/**
 * The flag emoji for `username`'s country, or null if it's unknown,
 * private, or the lookup failed. A `null` result is cached too, but only
 * when it's a genuine "no country on file" (the profile responded, just
 * without a country) or a definitive 404 (no such profile) — not a
 * transient network error or server hiccup, which would otherwise
 * permanently blank the flag for every opponent seen during one flaky
 * page load, with no way to retry short of clearing IndexedDB.
 */
export async function getCountryFlag(username: string): Promise<string | null> {
  const cacheKey = username.toLowerCase()
  const cached = await getItem<string | null>(STORES.COUNTRIES, cacheKey)
  if (cached !== undefined) return cached ? countryCodeToFlag(cached) : null

  let response: Response
  try {
    response = await fetch(`${PROFILE_BASE_URL}/${encodeURIComponent(username)}`)
  } catch {
    // Network error — leave uncached so it's retried on a future load.
    return null
  }

  if (response.ok) {
    const data = (await response.json()) as { country?: string }
    const code = data.country?.split('/').pop() ?? null
    await setItem(STORES.COUNTRIES, cacheKey, code)
    return code ? countryCodeToFlag(code) : null
  }

  if (response.status === 404) {
    // No such profile — a genuine, stable miss worth caching.
    await setItem(STORES.COUNTRIES, cacheKey, null)
    return null
  }

  // Other non-ok status (5xx, rate limiting, etc.) is likely transient —
  // leave uncached so it's retried on a future load.
  return null
}
