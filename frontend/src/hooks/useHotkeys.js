import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'

const GO = { o: '/', i: '/incidents', a: '/alerts', c: '/ai', t: '/ai/team', s: '/settings', v: '/tv' }

/** Global shortcuts: "g" then o/i/a/c/t/s/v to navigate, "/" to focus the page search. */
export default function useHotkeys() {
  const nav = useNavigate()
  useEffect(() => {
    let armed = false
    let timer
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target
      const tag = t?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t?.isContentEditable) return
      if (e.key === '/') {
        const el = document.querySelector('[data-search]')
        if (el) { e.preventDefault(); el.focus() }
        return
      }
      if (armed) {
        armed = false
        clearTimeout(timer)
        const to = GO[e.key.toLowerCase()]
        if (to) { e.preventDefault(); nav(to) }
        return
      }
      if (e.key === 'g') {
        armed = true
        timer = setTimeout(() => { armed = false }, 1200)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); clearTimeout(timer) }
  }, [nav])
}
