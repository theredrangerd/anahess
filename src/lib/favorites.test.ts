import { describe, it, expect, afterEach } from 'vitest'
import { isFavorite, setFavorite, getFavoriteIds } from './favorites'

afterEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('anahess')
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
})

describe('favorites', () => {
  it('is not a favorite when never set', async () => {
    expect(await isFavorite('https://chess.com/game/1')).toBe(false)
  })

  it('becomes a favorite after setFavorite(id, true)', async () => {
    await setFavorite('https://chess.com/game/1', true)
    expect(await isFavorite('https://chess.com/game/1')).toBe(true)
  })

  it('stops being a favorite after setFavorite(id, false)', async () => {
    await setFavorite('https://chess.com/game/1', true)
    await setFavorite('https://chess.com/game/1', false)
    expect(await isFavorite('https://chess.com/game/1')).toBe(false)
  })

  it('keeps different games independent', async () => {
    await setFavorite('https://chess.com/game/1', true)
    expect(await isFavorite('https://chess.com/game/2')).toBe(false)
  })

  it('getFavoriteIds returns every currently-favorited game id', async () => {
    await setFavorite('https://chess.com/game/1', true)
    await setFavorite('https://chess.com/game/2', true)
    await setFavorite('https://chess.com/game/3', true)
    await setFavorite('https://chess.com/game/2', false) // un-favorited, should be excluded

    const ids = await getFavoriteIds()
    expect(ids).toEqual(new Set(['https://chess.com/game/1', 'https://chess.com/game/3']))
  })

  it('getFavoriteIds returns an empty set when nothing is favorited', async () => {
    expect(await getFavoriteIds()).toEqual(new Set())
  })
})
