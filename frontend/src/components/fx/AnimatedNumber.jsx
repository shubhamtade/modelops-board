import { useEffect, useRef, useState } from 'react'
import { animate, useReducedMotion } from 'framer-motion'

/**
 * Count-up number. Animates from the previous value to the new one.
 * `format` receives the in-flight number and returns the text to show.
 */
export default function AnimatedNumber({ value, decimals = 0, format, duration = 0.8, fallback = '—', className }) {
  const ref = useRef(null)
  const prev = useRef(0)
  const reduce = useReducedMotion()
  const fmtRef = useRef(null)
  fmtRef.current = format || ((n) => Number(n).toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }))
  // constant initial child so React never overwrites the animated text
  const [initial] = useState(() => (value == null || Number.isNaN(value) ? fallback : fmtRef.current(reduce ? value : 0)))

  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    if (value == null || Number.isNaN(value)) { el.textContent = fallback; return undefined }
    if (reduce) { el.textContent = fmtRef.current(value); prev.current = value; return undefined }
    const ctl = animate(prev.current, value, {
      duration,
      ease: 'easeOut',
      onUpdate: (v) => { el.textContent = fmtRef.current(v) },
      onComplete: () => { el.textContent = fmtRef.current(value) },
    })
    prev.current = value
    return () => ctl.stop()
  }, [value, duration, reduce, fallback])

  return <span ref={ref} className={`tabular-nums ${className || ''}`}>{initial}</span>
}
