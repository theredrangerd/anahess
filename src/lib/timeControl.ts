// Chess.com's raw `time_control` string comes in three shapes:
//   "600"       -> plain seconds, no increment
//   "180+2"     -> seconds + per-move increment (also in seconds)
//   "1/86400"   -> daily/correspondence: always "1/<secondsPerMove>"
export interface TimeControlDisplay {
  icon: string
  label: string
}

const CLOCK_ICON = '⏱'
const DAILY_ICON = '📅'

function minutesOrSecondsLabel(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds} sec`
  const minutes = totalSeconds / 60
  const rounded = Math.round(minutes * 10) / 10
  return `${rounded} min`
}

export function formatTimeControl(tc: string): TimeControlDisplay {
  const dailyMatch = tc.match(/^\d+\/(\d+)$/)
  if (dailyMatch) {
    const days = Number(dailyMatch[1]) / 86400
    return { icon: DAILY_ICON, label: `${days} day${days === 1 ? '' : 's'}` }
  }

  const incrementMatch = tc.match(/^(\d+)\+(\d+)$/)
  if (incrementMatch) {
    const [, baseSeconds, incrementSeconds] = incrementMatch
    return { icon: CLOCK_ICON, label: `${minutesOrSecondsLabel(Number(baseSeconds))} + ${incrementSeconds}s` }
  }

  const plainMatch = tc.match(/^(\d+)$/)
  if (plainMatch) {
    return { icon: CLOCK_ICON, label: minutesOrSecondsLabel(Number(plainMatch[1])) }
  }

  return { icon: CLOCK_ICON, label: tc }
}
