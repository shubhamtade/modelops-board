import { AnimatePresence, motion } from 'framer-motion'
import { useLocation, useOutlet } from 'react-router-dom'

/** Fade + slide between routes. Keeps the exiting route's element alive during the exit. */
export default function PageTransition() {
  const loc = useLocation()
  const outlet = useOutlet()
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={loc.pathname}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.28, ease: 'easeOut' } }}
        exit={{ opacity: 0, y: -6, transition: { duration: 0.14, ease: 'easeIn' } }}
        className="h-full"
      >
        {outlet}
      </motion.div>
    </AnimatePresence>
  )
}
