import { useEffect, useMemo, useState } from 'react'
import Modal from './Modal'
import ProgressBar from './ProgressBar'

const STATUS_STYLE = {
  running: 'bg-emerald-100 text-emerald-700',
  paused: 'bg-amber-100 text-amber-700',
  stopped: 'bg-gray-200 text-gray-700',
  completed: 'bg-blue-100 text-blue-700'
}

function formatDate(value) {
  if (!value) return '-'
  try {
    return new Date(value).toLocaleString()
  } catch {
    return value
  }
}

function CampaignsTab({
  accounts,
  templates,
  recipients,
  campaigns,
  settings,
  onStart,
  onStop,
  onStopAll,
  onPause,
  onResume,
  onExport,
  onFetchDetails,
  onRefreshHistory,
  onError
}) {
  const [accountId, setAccountId] = useState('')
  const [templateId, setTemplateId] = useState('')
  const [recipientListId, setRecipientListId] = useState('')
  const [sendDelayMs, setSendDelayMs] = useState('3000')
  const [maxRetries, setMaxRetries] = useState('2')
  const [batchSize, setBatchSize] = useState('0')
  const [batchPauseMs, setBatchPauseMs] = useState('0')
  const [jitterMs, setJitterMs] = useState('0')
  const [dryRun, setDryRun] = useState(false)
  const [loading, setLoading] = useState(false)
  const [detailsModal, setDetailsModal] = useState(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const safeAccounts = useMemo(
    () => (Array.isArray(accounts) ? accounts.filter((item) => item && typeof item === 'object') : []),
    [accounts]
  )
  const safeTemplates = useMemo(
    () => (Array.isArray(templates) ? templates.filter((item) => item && typeof item === 'object') : []),
    [templates]
  )
  const safeRecipients = useMemo(
    () => (Array.isArray(recipients) ? recipients.filter((item) => item && typeof item === 'object') : []),
    [recipients]
  )
  const safeCampaigns = useMemo(
    () => (Array.isArray(campaigns) ? campaigns.filter((item) => item && typeof item === 'object') : []),
    [campaigns]
  )

  useEffect(() => {
    const defaults = settings?.campaignDefaults || {}
    setSendDelayMs(String(defaults.sendDelayMs ?? 3000))
    setMaxRetries(String(defaults.maxRetries ?? 2))
    setBatchSize(String(defaults.batchSize ?? 0))
    setBatchPauseMs(String(defaults.batchPauseMs ?? 0))
    setJitterMs(String(defaults.jitterMs ?? 0))
    setDryRun(Boolean(defaults.dryRun))
  }, [settings])

  const activeCampaigns = useMemo(
    () => safeCampaigns.filter((campaign) => campaign.status === 'running' || campaign.status === 'paused'),
    [safeCampaigns]
  )

  const recentCampaigns = useMemo(
    () => safeCampaigns.filter((campaign) => campaign.status === 'stopped' || campaign.status === 'completed'),
    [safeCampaigns]
  )

  const runGuardrails = () => {
    const list = safeRecipients.find((item) => item.id === recipientListId)
    const account = safeAccounts.find((item) => item.id === accountId)
    const template = safeTemplates.find((item) => item.id === templateId)

    const subjectText = String(template?.subject || '').trim()
    const bodyText = String(template?.body || '').trim()
    if (!subjectText || !bodyText) {
      onError('Guardrail: Template subject/body cannot be empty.')
      return false
    }
    if (Number(batchPauseMs) > 0 && Number(batchSize) <= 0) {
      onError('Guardrail: Batch pause is set, but batch size is 0.')
      return false
    }
    if ((list?.emails?.length || 0) > 1000) {
      const proceed = window.confirm(
        `This list has ${list.emails.length} recipients. Continue with this campaign?`
      )
      if (!proceed) return false
    }
    const smtpHost = String(account?.smtp || '').toLowerCase()
    const senderEmail = String(account?.email || '').toLowerCase()
    if (smtpHost.includes('gmail') && !senderEmail.includes('gmail')) {
      const proceed = window.confirm(
        'SMTP host looks Gmail but sender email domain is different. Continue anyway?'
      )
      if (!proceed) return false
    }
    return true
  }

  const startCampaign = async () => {
    if (!accountId || !templateId || !recipientListId) {
      onError('Please select account, template, and recipient list')
      return
    }

    if (!runGuardrails()) return

    try {
      setLoading(true)
      await onStart({
        accountId,
        templateId,
        recipientListId,
        options: {
          sendDelayMs: Number(sendDelayMs),
          maxRetries: Number(maxRetries),
          batchSize: Number(batchSize),
          batchPauseMs: Number(batchPauseMs),
          jitterMs: Number(jitterMs),
          dryRun
        }
      })
    } catch (error) {
      onError(error?.message || 'Failed to start campaign')
    } finally {
      setLoading(false)
    }
  }

  const handleStop = async (campaignId) => {
    try {
      await onStop(campaignId)
      await onRefreshHistory()
    } catch (error) {
      onError(error?.message || 'Failed to stop campaign')
    }
  }

  const handleStopAll = async () => {
    try {
      await onStopAll()
      await onRefreshHistory()
    } catch (error) {
      onError(error?.message || 'Failed to stop all campaigns')
    }
  }

  const handlePauseResume = async (campaign) => {
    try {
      if (campaign.status === 'running') {
        await onPause(campaign.campaignId)
      } else if (campaign.status === 'paused') {
        await onResume(campaign.campaignId)
      }
    } catch (error) {
      onError(error?.message || 'Failed to update campaign')
    }
  }

  const handleExport = async (campaignId) => {
    try {
      await onExport(campaignId)
    } catch (error) {
      onError(error?.message || 'Failed to export campaign results')
    }
  }

  const openDetails = async (campaign) => {
    try {
      setDetailsLoading(true)
      const details = await onFetchDetails(campaign.campaignId)
      setDetailsModal({
        campaign,
        logs: Array.isArray(details?.logs)
          ? details.logs.filter((item) => item && typeof item === 'object')
          : []
      })
    } catch (error) {
      onError(error?.message || 'Failed to load campaign details')
    } finally {
      setDetailsLoading(false)
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-gray-800">Campaign Runner</h2>
        <p className="mt-1 text-sm text-gray-500">Select account, template, and recipient list to start sending.</p>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          <select
            className="rounded border border-gray-300 px-3 py-2"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
          >
            <option value="">Select Account</option>
            {safeAccounts.map((account, index) => (
              <option key={account.id || `account-${index}`} value={account.id || ''}>
                {String(account.name || `Account ${index + 1}`)} ({String(account.email || '-')})
              </option>
            ))}
          </select>

          <select
            className="rounded border border-gray-300 px-3 py-2"
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
          >
            <option value="">Select Template</option>
            {safeTemplates.map((template, index) => (
              <option key={template.id || `template-${index}`} value={template.id || ''}>
                {String(template.name || `Template ${index + 1}`)}
              </option>
            ))}
          </select>

          <select
            className="rounded border border-gray-300 px-3 py-2"
            value={recipientListId}
            onChange={(e) => setRecipientListId(e.target.value)}
          >
            <option value="">Select Recipient List</option>
            {safeRecipients.map((list, index) => (
              <option key={list.id || `list-${index}`} value={list.id || ''}>
                {String(list.listName || `List ${index + 1}`)} ({list.emails?.length || 0})
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-6">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-600">
              Send Delay (ms)
            </label>
            <input
              type="number"
              className="w-full rounded border border-gray-300 px-3 py-2"
              value={sendDelayMs}
              onChange={(e) => setSendDelayMs(e.target.value)}
              placeholder="3000"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-600">
              Max Retries
            </label>
            <input
              type="number"
              className="w-full rounded border border-gray-300 px-3 py-2"
              value={maxRetries}
              onChange={(e) => setMaxRetries(e.target.value)}
              placeholder="2"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-600">
              Batch Size
            </label>
            <input
              type="number"
              className="w-full rounded border border-gray-300 px-3 py-2"
              value={batchSize}
              onChange={(e) => setBatchSize(e.target.value)}
              placeholder="0"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-600">
              Batch Pause (ms)
            </label>
            <input
              type="number"
              className="w-full rounded border border-gray-300 px-3 py-2"
              value={batchPauseMs}
              onChange={(e) => setBatchPauseMs(e.target.value)}
              placeholder="0"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-600">
              Jitter (ms)
            </label>
            <input
              type="number"
              className="w-full rounded border border-gray-300 px-3 py-2"
              value={jitterMs}
              onChange={(e) => setJitterMs(e.target.value)}
              placeholder="0"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-600">Mode</label>
            <label className="flex items-center gap-2 rounded border border-gray-300 px-3 py-2 text-sm text-gray-700">
              <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
              Dry Run
            </label>
          </div>
        </div>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => void startCampaign()}
            disabled={loading}
            className="rounded bg-slate-900 px-4 py-2 text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {loading ? 'Starting...' : dryRun ? 'Start Dry Run' : 'Start Campaign'}
          </button>
          <button
            type="button"
            onClick={() => void onRefreshHistory()}
            className="rounded border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
          >
            Refresh History
          </button>
          <button
            type="button"
            onClick={() => void handleStopAll()}
            className="rounded border border-rose-300 px-4 py-2 text-rose-700 hover:bg-rose-50"
          >
            Stop All
          </button>
        </div>
      </section>

      <section className="rounded-lg bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold text-gray-800">Active Campaigns</h3>

        <div className="mt-4 space-y-3">
          {activeCampaigns.map((campaign) => {
            const statusClass = STATUS_STYLE[campaign.status] || STATUS_STYLE.stopped
            const canControl = campaign.status === 'running' || campaign.status === 'paused'

            return (
              <div
                key={
                  campaign.campaignId ||
                  `${campaign.startedAt || 'campaign'}-${campaign.accountId || 'unknown'}`
                }
                className="rounded-lg border border-gray-200 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-gray-800">
                      {campaign.accountName} ({campaign.accountEmail})
                    </p>
                    <p className="text-sm text-gray-500">
                      Template: {campaign.templateName} | List: {campaign.recipientListName}
                    </p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${statusClass}`}>
                    {campaign.status}
                  </span>
                </div>

                <div className="mt-3 text-xs text-gray-500">
                  Delay: {campaign.options?.sendDelayMs || 3000}ms | Retries:{' '}
                  {campaign.options?.maxRetries ?? 2} | Batch: {campaign.options?.batchSize || 0} | Jitter:{' '}
                  {campaign.options?.jitterMs || 0}ms | Dry Run: {campaign.options?.dryRun ? 'Yes' : 'No'}
                </div>

                <div className="mt-4">
                  <ProgressBar sent={campaign.sent} total={campaign.total} />
                  <p className="mt-2 text-sm text-gray-600">
                    Progress: {campaign.sent}/{campaign.total} sent | Failed: {campaign.failed} | Suppressed:{' '}
                    {campaign.skipped || 0}
                  </p>
                </div>

                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleStop(campaign.campaignId)}
                    disabled={!canControl}
                    className="rounded bg-rose-100 px-3 py-1 text-sm text-rose-700 hover:bg-rose-200 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Stop
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePauseResume(campaign)}
                    disabled={!canControl}
                    className="rounded bg-amber-100 px-3 py-1 text-sm text-amber-700 hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {campaign.status === 'paused' ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExport(campaign.campaignId)}
                    className="rounded bg-indigo-100 px-3 py-1 text-sm text-indigo-700 hover:bg-indigo-200"
                  >
                    Export Logs
                  </button>
                  <button
                    type="button"
                    onClick={() => void openDetails(campaign)}
                    className="rounded bg-slate-100 px-3 py-1 text-sm text-slate-700 hover:bg-slate-200"
                  >
                    {detailsLoading ? 'Loading...' : 'View Details'}
                  </button>
                </div>
              </div>
            )
          })}

          {!activeCampaigns.length && <p className="text-sm text-gray-500">No active campaigns right now.</p>}
        </div>
      </section>

      <section className="rounded-lg bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold text-gray-800">Recent Campaigns</h3>
        <div className="mt-4 space-y-3">
          {recentCampaigns.map((campaign) => {
            const statusClass = STATUS_STYLE[campaign.status] || STATUS_STYLE.stopped
            return (
              <div
                key={
                  campaign.campaignId ||
                  `${campaign.startedAt || 'campaign'}-${campaign.accountId || 'unknown'}`
                }
                className="rounded-lg border border-gray-200 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-gray-800">
                      {campaign.accountName} ({campaign.accountEmail})
                    </p>
                    <p className="text-sm text-gray-500">
                      Template: {campaign.templateName} | List: {campaign.recipientListName}
                    </p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${statusClass}`}>
                    {campaign.status}
                  </span>
                </div>
                <p className="mt-2 text-sm text-gray-600">
                  Sent: {campaign.sent}/{campaign.total} | Failed: {campaign.failed} | Suppressed:{' '}
                  {campaign.skipped || 0}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  Started: {formatDate(campaign.startedAt)} | Completed: {formatDate(campaign.completedAt)}
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleExport(campaign.campaignId)}
                    className="rounded bg-indigo-100 px-3 py-1 text-sm text-indigo-700 hover:bg-indigo-200"
                  >
                    Export Logs
                  </button>
                  <button
                    type="button"
                    onClick={() => void openDetails(campaign)}
                    className="rounded bg-slate-100 px-3 py-1 text-sm text-slate-700 hover:bg-slate-200"
                  >
                    View Details
                  </button>
                </div>
              </div>
            )
          })}

          {!recentCampaigns.length && <p className="text-sm text-gray-500">No completed or stopped campaigns yet.</p>}
        </div>
      </section>

      {detailsModal && (
        <Modal
          title={`Campaign Details: ${String(detailsModal.campaign?.campaignId || 'unknown').slice(0, 8)}...`}
          onClose={() => setDetailsModal(null)}
        >
          <div className="space-y-2">
            {detailsModal.logs.map((item, idx) => (
              <div key={`${item.email}-${idx}`} className="rounded border border-gray-200 p-3 text-sm">
                <p>
                  <span className="font-semibold">Email:</span> {item.email}
                </p>
                <p>
                  <span className="font-semibold">Status:</span> {item.status}
                </p>
                <p>
                  <span className="font-semibold">Attempts:</span> {item.attempts}
                </p>
                <p>
                  <span className="font-semibold">Error:</span> {item.error || '-'}
                </p>
                <p>
                  <span className="font-semibold">Time:</span> {formatDate(item.timestamp)}
                </p>
              </div>
            ))}
            {!detailsModal.logs.length && <p className="text-sm text-gray-500">No detailed logs available yet.</p>}
          </div>
        </Modal>
      )}
    </div>
  )
}

export default CampaignsTab
