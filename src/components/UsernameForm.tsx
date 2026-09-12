// src/components/UsernameForm.tsx
import { useState } from 'react'

interface UsernameFormProps {
  defaultUsername: string
  onSubmit: (username: string) => void
}

export function UsernameForm({ defaultUsername, onSubmit }: UsernameFormProps) {
  const [value, setValue] = useState(defaultUsername)

  return (
    <form
      className="username-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (value.trim()) onSubmit(value.trim())
      }}
    >
      <label htmlFor="username">Chess.com username</label>
      <input
        id="username"
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="e.g. hikaru"
      />
      <button type="submit">Load games</button>
    </form>
  )
}
