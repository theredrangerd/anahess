// src/lib/soundPlayer.ts
// Thin playback wrapper around the Chess.com default-theme move sounds in
// public/sounds/ (see soundAssetsForNode in moveSound.ts for what plays
// when). One HTMLAudioElement per asset, created lazily and rewound
// rather than recreated on each call, so rapid stepping through a line
// doesn't pile up Audio objects.
import type { SoundAsset } from './moveSound'

const MUTED_KEY = 'anahess.soundMuted'

const SOUND_FILES: Record<SoundAsset, string> = {
  'move-self': '/sounds/move-self.mp3',
  'move-opponent': '/sounds/move-opponent.mp3',
  capture: '/sounds/capture.mp3',
  castle: '/sounds/castle.mp3',
  check: '/sounds/move-check.mp3',
  promotion: '/sounds/promote.mp3',
  'game-end': '/sounds/game-end.mp3',
}

const audioCache = new Map<SoundAsset, HTMLAudioElement>()

function audioFor(asset: SoundAsset): HTMLAudioElement {
  let audio = audioCache.get(asset)
  if (!audio) {
    audio = new Audio(SOUND_FILES[asset])
    audioCache.set(asset, audio)
  }
  return audio
}

export function isSoundMuted(): boolean {
  return localStorage.getItem(MUTED_KEY) === 'true'
}

export function setSoundMuted(muted: boolean): void {
  localStorage.setItem(MUTED_KEY, String(muted))
}

/**
 * Plays each asset from the start, ignoring both autoplay-policy
 * rejections (e.g. before the user's first interaction with the page) and
 * environments where `play()` doesn't return a promise at all — jsdom in
 * tests, most notably, real browsers always do. No-ops entirely while
 * muted.
 */
export function playSounds(assets: SoundAsset[]): void {
  if (isSoundMuted()) return
  for (const asset of assets) {
    const audio = audioFor(asset)
    audio.currentTime = 0
    try {
      audio.play()?.catch(() => {})
    } catch {
      // Playback can throw synchronously too (e.g. no supported source);
      // sound is a nice-to-have, never worth surfacing as an app error.
    }
  }
}
