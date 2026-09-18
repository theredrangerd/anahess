import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { getCountryFlag, countryCodeToFlag } from './countryLookup'

afterEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('anahess')
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
})

describe('countryCodeToFlag', () => {
  it('converts a two-letter ISO code into its flag emoji', () => {
    expect(countryCodeToFlag('SG')).toBe('🇸🇬')
    expect(countryCodeToFlag('us')).toBe('🇺🇸')
  })
})

describe('getCountryFlag', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('fetches the profile, derives the flag from the country URL, and caches it', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ country: 'https://api.chess.com/pub/country/SG' }),
    }) as unknown as typeof fetch

    const flag = await getCountryFlag('exampleuser')

    expect(flag).toBe('🇸🇬')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('does not re-fetch on a second call for the same username (cache hit)', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ country: 'https://api.chess.com/pub/country/SG' }),
    }) as unknown as typeof fetch

    await getCountryFlag('exampleuser')
    await getCountryFlag('exampleuser')

    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('caches the lookup case-insensitively by username', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ country: 'https://api.chess.com/pub/country/SG' }),
    }) as unknown as typeof fetch

    await getCountryFlag('ExampleUser')
    await getCountryFlag('exampleuser')

    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('returns null and caches null when the profile fetch fails', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 }) as unknown as typeof fetch

    const flag = await getCountryFlag('nobody')
    expect(flag).toBeNull()

    // Second call must not re-fetch, even for a cached failure.
    await getCountryFlag('nobody')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('returns null when the profile has no country field', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    }) as unknown as typeof fetch

    expect(await getCountryFlag('nobody')).toBeNull()
  })

  it('returns null when fetch itself throws (network failure)', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network down')) as unknown as typeof fetch

    expect(await getCountryFlag('nobody')).toBeNull()
  })

  it('does not cache a network failure, so a later call retries', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network down')) as unknown as typeof fetch
    await getCountryFlag('someone')

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ country: 'https://api.chess.com/pub/country/SG' }),
    }) as unknown as typeof fetch
    const flag = await getCountryFlag('someone')

    expect(flag).toBe('🇸🇬')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('does not cache a non-404 error status (e.g. a 500 or rate limit), so a later call retries', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500 }) as unknown as typeof fetch
    await getCountryFlag('someone-else')

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ country: 'https://api.chess.com/pub/country/SG' }),
    }) as unknown as typeof fetch
    const flag = await getCountryFlag('someone-else')

    expect(flag).toBe('🇸🇬')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
