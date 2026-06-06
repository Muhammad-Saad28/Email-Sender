import React from 'react'

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null, errorInfo: null, copyStatus: '' }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo })
    console.error('ErrorBoundary caught a renderer error:', error, errorInfo)
    if (typeof this.props.onError === 'function') {
      this.props.onError(error, errorInfo)
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null, copyStatus: '' })
    if (typeof this.props.onReset === 'function') {
      this.props.onReset()
    }
  }

  buildErrorDetails() {
    const now = new Date().toISOString()
    const title = this.props.title || 'Something went wrong'
    const message = this.props.message || 'An unexpected UI error occurred.'
    const errorMessage = String(this.state.error?.message || '')
    const errorStack = String(this.state.error?.stack || '')
    const componentStack = String(this.state.errorInfo?.componentStack || '')

    return [
      `Time: ${now}`,
      `Title: ${title}`,
      `Message: ${message}`,
      `Error: ${errorMessage}`,
      '',
      'Stack:',
      errorStack || '(no stack available)',
      '',
      'Component Stack:',
      componentStack || '(no component stack available)'
    ].join('\n')
  }

  async handleCopyDetails() {
    const details = this.buildErrorDetails()

    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(details)
      } else {
        const area = document.createElement('textarea')
        area.value = details
        area.setAttribute('readonly', 'true')
        area.style.position = 'fixed'
        area.style.left = '-9999px'
        document.body.appendChild(area)
        area.select()
        document.execCommand('copy')
        document.body.removeChild(area)
      }

      this.setState({ copyStatus: 'copied' })
      window.setTimeout(() => this.setState({ copyStatus: '' }), 1800)
    } catch {
      this.setState({ copyStatus: 'failed' })
      window.setTimeout(() => this.setState({ copyStatus: '' }), 1800)
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    const title = this.props.title || 'Something went wrong'
    const message =
      this.props.message ||
      'An unexpected UI error occurred. You can try again or restart the app.'
    const buttonLabel = this.props.buttonLabel || 'Try again'

    return (
      <div className="rounded-lg border border-rose-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-rose-700">{title}</h2>
        <p className="mt-2 text-sm text-gray-700">{message}</p>
        {this.state.error?.message && (
          <p className="mt-2 rounded bg-rose-50 px-3 py-2 text-xs text-rose-700">
            Error: {String(this.state.error.message)}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={this.handleReset}
            className="rounded bg-slate-900 px-4 py-2 text-white hover:bg-slate-800"
          >
            {buttonLabel}
          </button>
          <button
            type="button"
            onClick={() => void this.handleCopyDetails()}
            className="rounded border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
          >
            Copy Error Details
          </button>
        </div>
        {this.state.copyStatus === 'copied' && (
          <p className="mt-2 text-xs text-emerald-700">Error details copied.</p>
        )}
        {this.state.copyStatus === 'failed' && (
          <p className="mt-2 text-xs text-rose-700">Could not copy details.</p>
        )}
      </div>
    )
  }
}

export default ErrorBoundary
