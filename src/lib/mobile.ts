// 16 rather than 12: depth 12 misjudged real moves badly enough to mis-tag
// them (e.g. a sound Bxf7+ as a 'mistake'). The extra time is tolerable
// because moves can be reviewed as soon as each is analyzed (see App.tsx).
const DESKTOP_DEPTH = 16
const MOBILE_DEPTH = 8
const MOBILE_MAX_WIDTH = 768

/** Coarse mobile check: narrow viewport OR a touch-primary UA hint. */
export function isMobile(): boolean {
  if (typeof window === 'undefined') return false
  const narrow = window.innerWidth <= MOBILE_MAX_WIDTH
  const touchPrimary =
    typeof navigator !== 'undefined' && 'maxTouchPoints' in navigator && navigator.maxTouchPoints > 0
  return narrow && touchPrimary
}

export function analysisDepthFor(mobile: boolean): number {
  return mobile ? MOBILE_DEPTH : DESKTOP_DEPTH
}

// The quick first pass over a whole game (see GameView.tsx): shallow enough
// that every move has an eval and a tag within seconds, before the
// full-depth pass replaces them. Tags from it are provisional — depth 10
// can misjudge sharp moves (see DESKTOP_DEPTH) — which is why the deep pass
// still runs and why the preview never shows 'brilliant'.
const DESKTOP_PREVIEW_DEPTH = 10
const MOBILE_PREVIEW_DEPTH = 6

export function previewDepthFor(mobile: boolean): number {
  return mobile ? MOBILE_PREVIEW_DEPTH : DESKTOP_PREVIEW_DEPTH
}

// Every engine worker is a full single-threaded Stockfish with its own
// memory, so: one core left free for the page itself, at most 4 workers on
// desktop (enough to make a game's analysis several times faster without
// grabbing a whole workstation), and at most 2 on phones, where memory and
// heat are tighter. An unknown core count (older browsers don't report
// one) keeps the old single worker.
const DESKTOP_MAX_WORKERS = 4
const MOBILE_MAX_WORKERS = 2

export function enginePoolSizeFor(mobile: boolean, hardwareConcurrency: number | undefined): number {
  if (!hardwareConcurrency || !Number.isFinite(hardwareConcurrency)) return 1
  const max = mobile ? MOBILE_MAX_WORKERS : DESKTOP_MAX_WORKERS
  return Math.min(max, Math.max(1, Math.floor(hardwareConcurrency) - 1))
}
