import { describe, it, expect, afterEach } from 'vitest'
import { getItem, setItem, deleteItem } from './db'

afterEach(async () => {
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.deleteDatabase('anahess')
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
})

describe('db', () => {
  it('returns undefined for a key that was never set', async () => {
    expect(await getItem('missing')).toBeUndefined()
  })

  it('stores and retrieves a value by key', async () => {
    await setItem('game-1', { pgn: '1. e4 e5 *' })
    expect(await getItem('game-1')).toEqual({ pgn: '1. e4 e5 *' })
  })

  it('overwrites an existing value for the same key', async () => {
    await setItem('game-1', { pgn: 'first' })
    await setItem('game-1', { pgn: 'second' })
    expect(await getItem('game-1')).toEqual({ pgn: 'second' })
  })

  it('deletes a value by key', async () => {
    await setItem('game-1', { pgn: '1. e4 e5 *' })
    await deleteItem('game-1')
    expect(await getItem('game-1')).toBeUndefined()
  })

  it('keeps values under different keys independent', async () => {
    await setItem('game-1', { pgn: 'one' })
    await setItem('game-2', { pgn: 'two' })
    expect(await getItem('game-1')).toEqual({ pgn: 'one' })
    expect(await getItem('game-2')).toEqual({ pgn: 'two' })
  })
})
