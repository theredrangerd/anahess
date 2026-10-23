// src/components/icons.tsx — the small stroke-icon set used by the board
// toolbar. One viewBox, one stroke weight, currentColor throughout, so every
// control renders at the same optical size (the emoji/unicode glyphs they
// replace varied by platform font).
import type { ReactNode } from 'react'

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

export const IconFirst = () => (
  <Icon>
    <path d="M6 5v14" />
    <path d="M18 6l-8 6 8 6z" fill="currentColor" />
  </Icon>
)

export const IconPrev = () => (
  <Icon>
    <path d="M15 6l-6 6 6 6" strokeWidth="2.5" />
  </Icon>
)

export const IconNext = () => (
  <Icon>
    <path d="M9 6l6 6-6 6" strokeWidth="2.5" />
  </Icon>
)

export const IconLast = () => (
  <Icon>
    <path d="M18 5v14" />
    <path d="M6 6l8 6-8 6z" fill="currentColor" />
  </Icon>
)

export const IconPlay = () => (
  <Icon>
    <path d="M8 5.5v13l10-6.5z" fill="currentColor" />
  </Icon>
)

export const IconPause = () => (
  <Icon>
    <path d="M8 5v14M16 5v14" strokeWidth="3" />
  </Icon>
)

export const IconSound = () => (
  <Icon>
    <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" fill="currentColor" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" />
  </Icon>
)

export const IconMuted = () => (
  <Icon>
    <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" fill="currentColor" />
    <path d="M16 9.5l5 5M21 9.5l-5 5" />
  </Icon>
)

export const IconHint = () => (
  <Icon>
    <path d="M9 18h6M10 21h4" />
    <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
  </Icon>
)

export const IconBest = () => (
  <Icon>
    <path
      d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"
      fill="currentColor"
    />
  </Icon>
)
