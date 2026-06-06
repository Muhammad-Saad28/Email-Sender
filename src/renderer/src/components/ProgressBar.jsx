function ProgressBar({ sent, total }) {
  const percent = total > 0 ? Math.min(100, Math.round((sent / total) * 100)) : 0

  return (
    <div className="h-3 w-full rounded-full bg-gray-200">
      <div
        className="h-3 rounded-full bg-emerald-500 transition-all duration-300"
        style={{ width: `${percent}%` }}
      />
    </div>
  )
}

export default ProgressBar
