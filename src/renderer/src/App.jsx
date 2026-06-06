import { useEffect, useMemo, useState } from 'react'
import Sidebar from './components/Sidebar'
import AccountsTab from './components/AccountsTab'
import TemplatesTab from './components/TemplatesTab'
import RecipientsTab from './components/RecipientsTab'
import CampaignsTab from './components/CampaignsTab'
import SettingsTab from './components/SettingsTab'
import ToastNotification from './components/ToastNotification'
import ErrorBoundary from './components/ErrorBoundary'

const TABS = [
  { id: 'accounts', label: 'Accounts' },
  { id: 'templates', label: 'Templates' },
  { id: 'recipients', label: 'Recipients' },
  { id: 'campaigns', label: 'Campaigns' },
  { id: 'settings', label: 'Settings' }
]

const DEFAULT_SETTINGS = {
  campaignDefaults: {
    sendDelayMs: 3000,
    maxRetries: 2,
    batchSize: 0,
    batchPauseMs: 0,
    jitterMs: 0,
    dryRun: false
  },
  deliverability: {
    domainProfiles: {}
  },
  compliance: {
    appendFooter: false,
    unsubscribeUrl: '',
    footerHtml: '',
    suppressionList: []
  }
}

function uniqueByCampaignId(items) {
  const map = new Map()
  for (const item of items) {
    if (!item?.campaignId) continue
    map.set(item.campaignId, item)
  }
  return Array.from(map.values())
}

function toObjectList(input) {
  return Array.isArray(input) ? input.filter((item) => item && typeof item === 'object') : []
}

function App() {
  const [activeTab, setActiveTab] = useState('accounts')
  const [accounts, setAccounts] = useState([])
  const [templates, setTemplates] = useState([])
  const [recipients, setRecipients] = useState([])
  const [campaigns, setCampaigns] = useState([])
  const [campaignHistory, setCampaignHistory] = useState([])
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [toasts, setToasts] = useState([])
  const [apiReady, setApiReady] = useState(true)

  const notify = (type, message) => {
    const id =
      globalThis?.crypto?.randomUUID?.() ||
      `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    setToasts((prev) => [...prev, { id, type, message }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id))
    }, 3000)
  }

  const loadData = async () => {
    if (!window.api) {
      setApiReady(false)
      return
    }

    try {
      const [accountData, templateData, recipientData, campaignData, historyData, settingData] =
        await Promise.all([
          window.api.accounts.getAll(),
          window.api.templates.getAll(),
          window.api.recipients.getAll(),
          window.api.campaigns.status(),
          window.api.campaigns.history(),
          window.api.settings.get()
        ])

      setAccounts(toObjectList(accountData))
      setTemplates(toObjectList(templateData))
      setRecipients(toObjectList(recipientData))
      setCampaigns(toObjectList(campaignData))
      setCampaignHistory(toObjectList(historyData))
      setSettings(settingData || DEFAULT_SETTINGS)
    } catch (error) {
      notify('error', error?.message || 'Failed to load app data')
    }
  }

  const refreshCampaignHistory = async () => {
    if (!window.api) return
    const history = await window.api.campaigns.history()
    setCampaignHistory(toObjectList(history))
  }

  useEffect(() => {
    void loadData()
  }, [])

  useEffect(() => {
    if (!window.api) {
      setApiReady(false)
      return () => {}
    }

    const unsubscribe = window.api.onCampaignProgress((update) => {
      setCampaigns((prev) => {
        const idx = prev.findIndex((item) => item?.campaignId === update.campaignId)
        if (idx === -1) return [...prev, update]
        const next = [...prev]
        next[idx] = { ...next[idx], ...update }
        return next
      })

      if (update.status === 'completed' || update.status === 'stopped') {
        void refreshCampaignHistory()
      }
    })
    return () => unsubscribe()
  }, [])

  const campaignCards = useMemo(() => {
    const merged = uniqueByCampaignId([...campaignHistory, ...campaigns])
    return merged.map((campaign) => {
      const account = accounts.find((item) => item?.id === campaign.accountId)
      const template = templates.find((item) => item?.id === campaign.templateId)
      const recipientList = recipients.find((item) => item?.id === campaign.recipientListId)
      return {
        ...campaign,
        accountName: account?.name || 'Unknown Account',
        accountEmail: account?.email || '-',
        templateName: template?.name || 'Unknown Template',
        recipientListName: recipientList?.listName || 'Unknown List'
      }
    })
  }, [campaigns, campaignHistory, accounts, templates, recipients])

  const addAccount = async (data) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    const account = await window.api.accounts.add(data)
    setAccounts((prev) => toObjectList([...prev, account]))
    notify('success', 'Account added successfully')
  }

  const updateAccount = async (data) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    const account = await window.api.accounts.update(data)
    setAccounts((prev) => toObjectList(prev.map((item) => (item?.id === account.id ? account : item))))
    notify('success', 'Account updated')
  }

  const deleteAccount = async (id) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    await window.api.accounts.delete(id)
    setAccounts((prev) => toObjectList(prev.filter((item) => item?.id !== id)))
    notify('success', 'Account deleted')
  }

  const testAccount = async (id) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    const result = await window.api.accounts.test(id)
    notify(result.success ? 'success' : 'error', result.message)
  }

  const addTemplate = async (data) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    const template = await window.api.templates.add(data)
    setTemplates((prev) => toObjectList([...prev, template]))
    notify('success', 'Template added successfully')
  }

  const deleteTemplate = async (id) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    await window.api.templates.delete(id)
    setTemplates((prev) => toObjectList(prev.filter((item) => item?.id !== id)))
    notify('success', 'Template deleted')
  }

  const addRecipientList = async (data) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    const list = await window.api.recipients.add(data)
    setRecipients((prev) => toObjectList([...prev, list]))
    notify('success', 'Recipient list added')
  }

  const updateRecipientList = async (data) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    const list = await window.api.recipients.update(data)
    setRecipients((prev) => toObjectList(prev.map((item) => (item?.id === list.id ? list : item))))
    notify('success', 'Recipient list updated')
  }

  const deleteRecipientList = async (id) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    await window.api.recipients.delete(id)
    setRecipients((prev) => toObjectList(prev.filter((item) => item?.id !== id)))
    notify('success', 'Recipient list deleted')
  }

  const startCampaign = async (data) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    const state = await window.api.campaigns.start(data)
    setCampaigns((prev) => {
      const idx = prev.findIndex((item) => item?.campaignId === state.campaignId)
      if (idx === -1) return toObjectList([...prev, state])
      const next = [...prev]
      next[idx] = state
      return toObjectList(next)
    })
    notify('success', data.options?.dryRun ? 'Dry run campaign started' : 'Campaign started')
  }

  const stopCampaign = async (campaignId) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    await window.api.campaigns.stop(campaignId)
    notify('success', 'Campaign stopped')
  }

  const stopAllCampaigns = async () => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    await window.api.campaigns.stopAll()
    notify('success', 'All running campaigns stopped')
  }

  const pauseCampaign = async (campaignId) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    await window.api.campaigns.pause(campaignId)
    notify('success', 'Campaign paused')
  }

  const resumeCampaign = async (campaignId) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    await window.api.campaigns.resume(campaignId)
    notify('success', 'Campaign resumed')
  }

  const exportCampaignResults = async (campaignId) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    const data = await window.api.campaigns.results(campaignId)
    const blob = new Blob([data.csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${campaignId}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    notify('success', 'Campaign results exported')
  }

  const fetchCampaignDetails = async (campaignId) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    return window.api.campaigns.results(campaignId)
  }

  const saveSettings = async (data) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    const updated = await window.api.settings.update(data)
    setSettings(updated)
    notify('success', 'Settings saved')
  }

  const exportBackup = async () => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    const backup = await window.api.backup.export()
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `bulk-mailer-backup-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    notify('success', 'Backup exported')
  }

  const importBackup = async (parsed) => {
    if (!window.api) throw new Error('IPC bridge is unavailable')
    await window.api.backup.import(parsed)
    notify('success', 'Backup imported. Data reloaded.')
    await loadData()
  }

  if (!apiReady) {
    return (
      <div className="flex h-full items-center justify-center bg-gray-100 p-6">
        <div className="max-w-lg rounded-lg border border-rose-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold text-rose-700">Renderer Failed To Connect</h2>
          <p className="mt-2 text-sm text-gray-700">
            Preload IPC bridge is unavailable (`window.api` missing). Restart the app after
            latest changes, then check terminal for preload load errors.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full bg-gray-100">
      <Sidebar tabs={TABS} activeTab={activeTab} onTabChange={setActiveTab} />

      <main className="flex-1 overflow-y-auto p-6">
        <ErrorBoundary
          key={activeTab}
          title="Tab Render Error"
          message="This section ran into a UI error. You can retry this tab or switch to another one."
          buttonLabel="Retry This Tab"
          onError={(error) => notify('error', String(error?.message || 'Tab crashed unexpectedly'))}
        >
          {activeTab === 'accounts' && (
            <AccountsTab
              accounts={accounts}
              onAdd={addAccount}
              onUpdate={updateAccount}
              onDelete={deleteAccount}
              onTest={testAccount}
              onError={(message) => notify('error', message)}
            />
          )}

          {activeTab === 'templates' && (
            <TemplatesTab
              templates={templates}
              recipients={recipients}
              onAdd={addTemplate}
              onDelete={deleteTemplate}
              onError={(message) => notify('error', message)}
            />
          )}

          {activeTab === 'recipients' && (
            <RecipientsTab
              recipients={recipients}
              onAdd={addRecipientList}
              onUpdate={updateRecipientList}
              onDelete={deleteRecipientList}
              onError={(message) => notify('error', message)}
            />
          )}

          {activeTab === 'campaigns' && (
            <CampaignsTab
              accounts={accounts}
              templates={templates}
              recipients={recipients}
              campaigns={campaignCards}
              settings={settings}
              onStart={startCampaign}
              onStop={stopCampaign}
              onStopAll={stopAllCampaigns}
              onPause={pauseCampaign}
              onResume={resumeCampaign}
              onExport={exportCampaignResults}
              onFetchDetails={fetchCampaignDetails}
              onRefreshHistory={refreshCampaignHistory}
              onError={(message) => notify('error', message)}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsTab
              settings={settings}
              onSave={saveSettings}
              onExportBackup={exportBackup}
              onImportBackup={importBackup}
              onError={(message) => notify('error', message)}
            />
          )}
        </ErrorBoundary>
      </main>

      <ToastNotification toasts={toasts} />
    </div>
  )
}

export default App
