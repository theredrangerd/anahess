import { describe, it, expect } from 'vitest'
import { parseDeepLinkParams, extractGameId, findGameById } from './deepLink'
import type { ChesscomGame } from '../types'

function makeGame(url: string): ChesscomGame {
  return {
    pgn: '1. e4 e5 *',
    url,
    end_time: 1700000000,
    time_control: '600',
    white: { username: 'alice', result: 'win' },
    black: { username: 'bob', result: 'checkmated' },
  }
}

describe('parseDeepLinkParams', () => {
  it('reads both params when present', () => {
    expect(parseDeepLinkParams('?chesscomUser=alice&gameId=12345')).toEqual({
      chesscomUser: 'alice',
      gameId: '12345',
    })
  })

  it('returns null when gameId is missing', () => {
    expect(parseDeepLinkParams('?chesscomUser=alice')).toBeNull()
  })

  it('returns null when chesscomUser is missing', () => {
    expect(parseDeepLinkParams('?gameId=12345')).toBeNull()
  })

  it('returns null when there is no query string at all', () => {
    expect(parseDeepLinkParams('')).toBeNull()
  })

  it('returns null when a param is present but empty', () => {
    expect(parseDeepLinkParams('?chesscomUser=&gameId=12345')).toBeNull()
  })
})

describe('extractGameId', () => {
  it('extracts the ID from a live game URL', () => {
    expect(extractGameId('https://www.chess.com/game/live/123456789012')).toBe('123456789012')
  })

  it('extracts the ID from a daily game URL', () => {
    expect(extractGameId('https://www.chess.com/game/daily/809900100')).toBe('809900100')
  })

  it('extracts the ID when the URL has a trailing query string', () => {
    expect(extractGameId('https://www.chess.com/game/live/123456789012?username=exampleuser')).toBe(
      '123456789012'
    )
  })

  it('returns null for a URL that does not match the expected shape', () => {
    expect(extractGameId('https://www.chess.com/games/archive')).toBeNull()
  })
})

describe('findGameById', () => {
  it('finds the game whose URL ID matches', () => {
    const games = [makeGame('https://www.chess.com/game/live/111'), makeGame('https://www.chess.com/game/live/222')]
    expect(findGameById(games, '222')).toBe(games[1])
  })

  it('returns null when no game matches', () => {
    const games = [makeGame('https://www.chess.com/game/live/111')]
    expect(findGameById(games, '999')).toBeNull()
  })

  it('returns null for an empty games list', () => {
    expect(findGameById([], '111')).toBeNull()
  })
})
