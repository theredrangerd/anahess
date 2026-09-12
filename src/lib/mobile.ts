const DESKTOP_DEPTH = 12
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
