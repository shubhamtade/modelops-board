import { useCallback, useState } from 'react'

export default function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const toggle = useCallback(() => {
    setDark((d) => {
      const next = !d
      document.documentElement.classList.toggle('dark', next)
      try { localStorage.setItem('mo_theme', next ? 'dark' : 'light') } catch { /* noop */ }
      return next
    })
  }, [])
  return [dark, toggle]
}
