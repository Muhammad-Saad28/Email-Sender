import { useEffect, useMemo, useState } from 'react'

function parseDomainProfiles(input) {
  const result = {}
  const lines = String(input || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  for (const line of lines) {
    const [domain, value] = line.split('=').map((part) => part.trim())
    const delay = Number(value)
    if (!domain || !Number.isFinite(delay) || delay < 0) continue
    result[domain.toLowerCase()] = { minDelayMs: delay }
  }

  return result
}

function toDomainProfilesText(profiles) {
  return Object.entries(profiles || {})
    .map(([domain, config]) => `${domain}=${config?.minDelayMs ?? 0}`)
    .join('\n')
}

function toSuppressionListText(value) {
  return (Array.isArray(value) ? value : []).join('\n')
}

function SettingsTab({ settings, onSave, onExportBackup, onImportBackup, onError }) {
  const [loading, setLoading] = useState(false)
  const [domainProfilesText, setDomainProfilesText] = useState('')
  const [form, setForm] = useState({
    sendDelayMs: String(settings?.campaignDefaults?.sendDelayMs ?? 3000),
    maxRetries: String(settings?.campaignDefaults?.maxRetries ?? 2),
    batchSize: String(settings?.campaignDefaults?.batchSize ?? 0),
    batchPauseMs: String(settings?.campaignDefaults?.batchPauseMs ?? 0),
    jitterMs: String(settings?.campaignDefaults?.jitterMs ?? 0),
    appendFooter: Boolean(settings?.compliance?.appendFooter),
    unsubscribeUrl: settings?.compliance?.unsubscribeUrl || '',
    footerHtml: settings?.compliance?.footerHtml || '',
    suppressionListText: toSuppressionListText(settings?.compliance?.suppressionList)
  })

  useEffect(() => {
    setDomainProfilesText(toDomainProfilesText(settings.deliverability?.domainProfiles))
    setForm({
      sendDelayMs: String(settings.campaignDefaults?.sendDelayMs ?? 3000),
      maxRetries: String(settings.campaignDefaults?.maxRetries ?? 2),
      batchSize: String(settings.campaignDefaults?.batchSize ?? 0),
      batchPauseMs: String(settings.campaignDefaults?.batchPauseMs ?? 0),
      jitterMs: String(settings.campaignDefaults?.jitterMs ?? 0),
      appendFooter: Boolean(settings.compliance?.appendFooter),
      unsubscribeUrl: settings.compliance?.unsubscribeUrl || '',
      footerHtml: settings.compliance?.footerHtml || '',
      suppressionListText: toSuppressionListText(settings?.compliance?.suppressionList)
    })
  }, [settings])

  const suppressionCount = useMemo(
    () =>
      form.suppressionListText
        .split('\n')
        .map((row) => row.trim())
        .filter(Boolean).length,
    [form.suppressionListText]
  )

  const setField = (key, value) => setForm((prev) => ({ ...prev, [key]: value }))

  const save = async () => {
    try {
      setLoading(true)
      await onSave({
        campaignDefaults: {
          sendDelayMs: Number(form.sendDelayMs),
          maxRetries: Number(form.maxRetries),
          batchSize: Number(form.batchSize),
          batchPauseMs: Number(form.batchPauseMs),
          jitterMs: Number(form.jitterMs)
        },
        deliverability: {
          domainProfiles: parseDomainProfiles(domainProfilesText)
        },
        compliance: {
          appendFooter: form.appendFooter,
          unsubscribeUrl: form.unsubscribeUrl.trim(),
          footerHtml: form.footerHtml,
          suppressionList: form.suppressionListText
            .split('\n')
            .map((row) => row.trim().toLowerCase())
            .filter(Boolean)
        }
      })
    } catch (error) {
      onError(error?.message || 'Failed to save settings')
    } finally {
      setLoading(false)
    }
  }

  const importBackup = async (event) => {
    const [file] = event.target.files || []
    if (!file) return

    try {
      const raw = await file.text()
      const parsed = JSON.parse(raw)
      await onImportBackup(parsed)
    } catch (error) {
      onError(error?.message || 'Failed to import backup')
    } finally {
      event.target.value = ''
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg bg-white p-5 shadow-sm">
        <h2 className="text-xl font-semibold text-gray-800">Global Settings</h2>
        <p className="mt-1 text-sm text-gray-500">
          Configure app-wide defaults, deliverability behavior, and compliance footer/suppression rules.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-gray-600">Default Send Delay (ms)</label>
            <input
              className="w-full rounded border border-gray-300 px-3 py-2"
              type="number"
              value={form.sendDelayMs}
              onChange={(e) => setField('sendDelayMs', e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-gray-600">Default Max Retries</label>
            <input
              className="w-full rounded border border-gray-300 px-3 py-2"
              type="number"
              value={form.maxRetries}
              onChange={(e) => setField('maxRetries', e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-gray-600">Default Jitter (ms)</label>
            <input
              className="w-full rounded border border-gray-300 px-3 py-2"
              type="number"
              value={form.jitterMs}
              onChange={(e) => setField('jitterMs', e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-gray-600">Default Batch Size</label>
            <input
              className="w-full rounded border border-gray-300 px-3 py-2"
              type="number"
              value={form.batchSize}
              onChange={(e) => setField('batchSize', e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-gray-600">Default Batch Pause (ms)</label>
            <input
              className="w-full rounded border border-gray-300 px-3 py-2"
              type="number"
              value={form.batchPauseMs}
              onChange={(e) => setField('batchPauseMs', e.target.value)}
            />
          </div>
        </div>

        <div className="mt-5">
          <label className="mb-1 block text-xs font-semibold uppercase text-gray-600">
            Domain Profiles (`domain=minDelayMs`)
          </label>
          <textarea
            className="min-h-28 w-full rounded border border-gray-300 px-3 py-2 font-mono text-sm"
            value={domainProfilesText}
            onChange={(e) => setDomainProfilesText(e.target.value)}
          />
          <p className="mt-1 text-xs text-gray-500">
            Example: `gmail.com=3000` means campaigns from Gmail accounts will not send faster than 3 seconds.
          </p>
        </div>

        <div className="mt-5 rounded border border-gray-200 p-4">
          <h3 className="text-sm font-semibold text-gray-700">Compliance Helpers</h3>
          <label className="mt-3 flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={form.appendFooter}
              onChange={(e) => setField('appendFooter', e.target.checked)}
            />
            Append compliance footer to every outgoing email
          </label>
          <div className="mt-3">
            <label className="mb-1 block text-xs font-semibold uppercase text-gray-600">Unsubscribe URL</label>
            <input
              className="w-full rounded border border-gray-300 px-3 py-2"
              value={form.unsubscribeUrl}
              onChange={(e) => setField('unsubscribeUrl', e.target.value)}
              placeholder="https://your-domain.com/unsubscribe"
            />
          </div>
          <div className="mt-3">
            <label className="mb-1 block text-xs font-semibold uppercase text-gray-600">Footer HTML</label>
            <textarea
              className="min-h-24 w-full rounded border border-gray-300 px-3 py-2 font-mono text-sm"
              value={form.footerHtml}
              onChange={(e) => setField('footerHtml', e.target.value)}
            />
            <p className="mt-1 text-xs text-gray-500">
              Use <code>{'{{unsubscribeUrl}}'}</code> token in footer to inject the URL automatically.
            </p>
          </div>
          <div className="mt-3">
            <label className="mb-1 block text-xs font-semibold uppercase text-gray-600">Suppression List</label>
            <textarea
              className="min-h-24 w-full rounded border border-gray-300 px-3 py-2 font-mono text-sm"
              value={form.suppressionListText}
              onChange={(e) => setField('suppressionListText', e.target.value)}
              placeholder="one@email.com"
            />
            <p className="mt-1 text-xs text-gray-500">
              {suppressionCount} suppressed email(s). One email per line.
            </p>
          </div>
        </div>

        <div className="mt-4">
          <button
            type="button"
            onClick={() => void save()}
            disabled={loading}
            className="rounded bg-slate-900 px-4 py-2 text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {loading ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </section>

      <section className="rounded-lg bg-white p-5 shadow-sm">
        <h3 className="text-lg font-semibold text-gray-800">Backup & Restore</h3>
        <p className="mt-1 text-sm text-gray-500">
          Export all local data (accounts, templates, recipients, history, settings) or restore from backup JSON.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void onExportBackup()}
            className="rounded border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50"
          >
            Export Backup JSON
          </button>
          <label className="rounded border border-gray-300 px-4 py-2 text-gray-700 hover:bg-gray-50">
            Import Backup JSON
            <input type="file" accept=".json" className="hidden" onChange={(e) => void importBackup(e)} />
          </label>
        </div>
      </section>
    </div>
  )
}

export default SettingsTab
