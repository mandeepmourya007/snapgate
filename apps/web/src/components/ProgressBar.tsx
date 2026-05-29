interface ProgressBarProps {
  accepted: number
  target?: number
}

export function ProgressBar({ accepted, target = 10 }: ProgressBarProps) {
  const pct = Math.min((accepted / target) * 100, 100)
  const filled = accepted >= target

  return (
    <div className="flex items-center gap-3">
      <div className="relative flex-1 h-2 rounded-full overflow-hidden bg-gray-200">
        {/* gradient track */}
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${pct}%`,
            background: filled
              ? '#22c55e'
              : 'linear-gradient(90deg, #ef4444 0%, #f97316 40%, #eab308 100%)',
          }}
        />
        {/* minimum marker line at 6/10 */}
        <div
          className="absolute top-0 h-full w-0.5 bg-white/80"
          style={{ left: '60%' }}
        />
      </div>
      <span className="shrink-0 text-sm font-semibold text-gray-700">
        {accepted} of {target}
      </span>
    </div>
  )
}
