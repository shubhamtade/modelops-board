import { useEffect, useState } from 'react'

/** Re-renders every `ms` and returns Date.now() (for clocks / relative-time tickers). */
export default function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}
