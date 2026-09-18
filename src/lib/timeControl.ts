// Chess.com's raw `time_control` string comes in three shapes:
//   "600"       -> plain seconds, no increment
//   "180+2"     -> seconds + per-move increment (also in seconds)
//   "1/86400"   -> daily/correspondence: always "1/<secondsPerMove>"
export interface TimeControlDisplay {
  icon: string
  label: string
  /** Chess.com-style shorthand for a compact badge, e.g. "10 | 0", "3 | 2". Daily controls reuse `label` here too (the "X | Y" shorthand doesn't apply to correspondence chess). */
  shortLabel: string
}

const CLOCK_ICON = '⏱'
const DAILY_ICON = '📅'

function minutesOrSecondsLabel(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds} sec`
  const minutes = totalSeconds / 60
  const rounded = Math.round(minutes * 10) / 10
  return `${rounded} min`
}

/** Base seconds as a bare minute count for the "X | Y" shorthand (e.g. 600 -> "10", 30 -> "0.5"). */
function minutesShorthand(totalSeconds: number): string {
  const minutes = totalSeconds / 60
  const rounded = Math.round(minutes * 10) / 10
  return `${rounded}`
}

export function formatTimeControl(tc: string): TimeControlDisplay {
  const dailyMatch = tc.match(/^\d+\/(\d+)$/)
  if (dailyMatch) {
    const days = Number(dailyMatch[1]) / 86400
    const label = `${days} day${days === 1 ? '' : 's'}`
    return { icon: DAILY_ICON, label, shortLabel: label }
  }

  const incrementMatch = tc.match(/^(\d+)\+(\d+)$/)
  if (incrementMatch) {
    const [, baseSeconds, incrementSeconds] = incrementMatch
    return {
      icon: CLOCK_ICON,
      label: `${minutesOrSecondsLabel(Number(baseSeconds))} + ${incrementSeconds}s`,
      shortLabel: `${minutesShorthand(Number(baseSeconds))} | ${incrementSeconds}`,
    }
  }

  const plainMatch = tc.match(/^(\d+)$/)
  if (plainMatch) {
    const baseSeconds = Number(plainMatch[1])
    return {
      icon: CLOCK_ICON,
      label: minutesOrSecondsLabel(baseSeconds),
      shortLabel: `${minutesShorthand(baseSeconds)} | 0`,
    }
  }

  return { icon: CLOCK_ICON, label: tc, shortLabel: tc }
}
