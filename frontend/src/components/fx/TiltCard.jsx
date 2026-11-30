import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion'

/** Card with subtle 3D hover tilt and a pointer-following glow. Tilt disabled for reduced-motion. */
export default function TiltCard({ children, className = '', max = 6, ...rest }) {
  const reduce = useReducedMotion()
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const sx = useSpring(x, { stiffness: 220, damping: 22 })
  const sy = useSpring(y, { stiffness: 220, damping: 22 })
  const rotateY = useTransform(sx, [-0.5, 0.5], [-max, max])
  const rotateX = useTransform(sy, [-0.5, 0.5], [max, -max])

  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    e.currentTarget.style.setProperty('--mx', `${px * 100}%`)
    e.currentTarget.style.setProperty('--my', `${py * 100}%`)
    if (!reduce) { x.set(px - 0.5); y.set(py - 0.5) }
  }
  const onLeave = () => { x.set(0); y.set(0) }

  return (
    <motion.div
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      style={reduce ? undefined : { rotateX, rotateY, transformPerspective: 800 }}
      className={`group relative ${className}`}
      {...rest}
    >
      <span className="spotlight pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
      {children}
    </motion.div>
  )
}
