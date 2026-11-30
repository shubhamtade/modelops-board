export function Skeleton({ className = '', style }) {
  return <div className={`skeleton ${className}`} style={style} aria-hidden="true" />
}

export function CardSkeleton({ lines = 3, className = '' }) {
  return (
    <div className={`card space-y-3 p-4 ${className}`}>
      <div className="flex items-start justify-between"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-4 w-16" /></div>
      <Skeleton className="h-3 w-1/3" />
      <Skeleton className="h-9 w-full" />
      <div className="grid grid-cols-4 gap-2 pt-1">{Array.from({ length: Math.max(lines, 4) }).slice(0, 4).map((_, i) => <Skeleton key={i} className="h-8" />)}</div>
    </div>
  )
}

export function OverviewSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading overview">
      <div className="flex items-center justify-between"><div className="space-y-2"><Skeleton className="h-6 w-40" /><Skeleton className="h-3 w-64" /></div><Skeleton className="h-9 w-36" /></div>
      <div className="card flex flex-wrap items-center gap-6 p-5">
        <Skeleton className="h-36 w-36 !rounded-full" />
        <div className="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <div className="grid gap-4 md:grid-cols-2">{Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} />)}</div>
        <div className="card hidden space-y-3 p-4 xl:block">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
      </div>
    </div>
  )
}

export function DetailSkeleton() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading model">
      <div className="card space-y-3 p-5"><Skeleton className="h-6 w-64" /><Skeleton className="h-3 w-96 max-w-full" /><Skeleton className="h-3 w-72 max-w-full" /></div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-20 !rounded-xl" />)}</div>
      <Skeleton className="h-60 w-full !rounded-xl" />
      <div className="grid gap-4 lg:grid-cols-2"><Skeleton className="h-44 !rounded-xl" /><Skeleton className="h-44 !rounded-xl" /></div>
    </div>
  )
}

export function ChartSkeleton({ height = 220 }) {
  return <Skeleton className="w-full !rounded-xl" style={{ height }} />
}

export function TableSkeleton({ rows = 5, cols = 5 }) {
  return (
    <div className="card overflow-hidden" role="status" aria-label="Loading">
      <div className="flex gap-4 border-b border-slate-200 px-3 py-3 dark:border-slate-800">{Array.from({ length: cols }).map((_, i) => <Skeleton key={i} className="h-3 flex-1" />)}</div>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-4 px-3 py-3.5">{Array.from({ length: cols }).map((__, i) => <Skeleton key={i} className="h-4 flex-1" />)}</div>
      ))}
    </div>
  )
}

export function AgentsSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading team">
      <div className="space-y-2"><Skeleton className="h-6 w-32" /><Skeleton className="h-3 w-96 max-w-full" /></div>
      <div className="mx-auto max-w-xl"><Skeleton className="h-28 !rounded-xl" /></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-32 !rounded-xl" />)}</div>
    </div>
  )
}
