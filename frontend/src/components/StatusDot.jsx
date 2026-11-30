import { statusMeta } from '../lib/status'

/** Status indicator: color + icon + text (never color alone). Down/degraded get a pulsing ring. */
export default function StatusDot({ status, size = 'md', showText = true, className = '' }) {
  const m = statusMeta(status)
  const Icon = m.icon
  const px = size === 'lg' ? 18 : size === 'sm' ? 12 : 14
  const pulse = status === 'down' || status === 'degraded'
  return (
    <span className={`inline-flex items-center gap-1.5 ${m.text} ${className}`} title={m.label}>
      <span className="relative flex items-center justify-center">
        {pulse && (
          <>
            <span className="absolute -inset-1 animate-ping rounded-full opacity-40" style={{ background: m.color, animationDuration: status === 'down' ? '1.2s' : '2.2s' }} />
            <span className="absolute -inset-0.5 rounded-full opacity-20" style={{ background: m.color }} />
          </>
        )}
        <Icon size={px} className="relative" />
      </span>
      {showText && <span className={`font-medium ${size === 'lg' ? 'text-sm' : 'text-xs'}`}>{m.label}</span>}
    </span>
  )
}
