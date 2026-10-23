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
