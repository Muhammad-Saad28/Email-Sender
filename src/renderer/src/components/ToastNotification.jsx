function ToastItem({ type, message }) {
  const styles = {
    success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    error: 'border-rose-200 bg-rose-50 text-rose-700'
  }

  const className = styles[type] || styles.success
  return <div className={`min-w-64 rounded-md border px-4 py-3 text-sm shadow ${className}`}>{message}</div>
}

function ToastNotification({ toasts }) {
  const safeToasts = Array.isArray(toasts) ? toasts.filter((item) => item && typeof item === 'object') : []
  if (!safeToasts.length) return null

  return (
    <div className="pointer-events-none fixed right-5 top-5 z-[60] space-y-2">
      {safeToasts.map((toast, index) => (
        <ToastItem key={toast.id || `toast-${index}`} type={toast.type} message={String(toast.message || '')} />
      ))}
    </div>
  )
}

export default ToastNotification
