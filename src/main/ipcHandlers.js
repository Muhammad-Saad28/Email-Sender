import { ipcMain } from 'electron'
import nodemailer from 'nodemailer'
import { v4 as uuidv4 } from 'uuid'
import { DATA_FILES } from './fileStore.js'
import {
  deleteAccountPassword,
  getAccountPassword,
  setAccountPassword
} from './credentialStore.js'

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
    domainProfiles: {
      'gmail.com': { minDelayMs: 3000 },
      'outlook.com': { minDelayMs: 3500 },
      'hotmail.com': { minDelayMs: 3500 },
      'yahoo.com': { minDelayMs: 4000 }
    }
  },
  compliance: {
    appendFooter: false,
    unsubscribeUrl: '',
    footerHtml:
      '<p style="font-size:12px;color:#6b7280;">You are receiving this email because you opted in. <a href="{{unsubscribeUrl}}">Unsubscribe</a>.</p>',
    suppressionList: []
  }
}

function sanitizeAccount(account) {
  const { password, ...safe } = account
  return safe
}

function sanitizeRecipientRow(row) {
  return {
    email: String(row.email || '').trim().toLowerCase(),
    variables: typeof row.variables === 'object' && row.variables ? row.variables : {}
  }
}

function normalizeRecipientRows(payload) {
  const rawRows = Array.isArray(payload?.recipients)
    ? payload.recipients
    : Array.isArray(payload?.emails)
      ? payload.emails.map((email) => ({ email, variables: {} }))
      : []

  const map = new Map()
  for (const item of rawRows) {
    const row = sanitizeRecipientRow(item)
    if (!row.email) continue
    if (!map.has(row.email)) {
      map.set(row.email, row)
    } else {
      const current = map.get(row.email)
      map.set(row.email, {
        email: row.email,
        variables: {
          ...current.variables,
          ...row.variables
        }
      })
    }
  }

  const recipients = Array.from(map.values())
  const emails = recipients.map((item) => item.email)
  return { recipients, emails }
}

function ensureRecipientShape(list) {
  const normalized = normalizeRecipientRows({
    recipients: list.recipients,
    emails: list.emails
  })
  return {
    ...list,
    emails: normalized.emails,
    recipients: normalized.recipients
  }
}

function buildCsv(records) {
  const escape = (value) => {
    const text = String(value ?? '')
    if (text.includes(',') || text.includes('"') || text.includes('\n')) {
      return `"${text.replace(/"/g, '""')}"`
    }
    return text
  }

  const header = [
    'campaignId',
    'email',
    'status',
    'attempts',
    'error',
    'subject',
    'timestamp',
    'dryRun',
    'variablesJson'
  ]

  const lines = [header.join(',')]
  for (const item of records || []) {
    lines.push(
      [
        item.campaignId,
        item.email,
        item.status,
        item.attempts,
        item.error || '',
        item.subject || '',
        item.timestamp || '',
        item.dryRun ? 'true' : 'false',
        JSON.stringify(item.variables || {})
      ]
        .map(escape)
        .join(',')
    )
  }
  return lines.join('\n')
}

function mergeSettings(input = {}) {
  return {
    ...DEFAULT_SETTINGS,
    ...input,
    campaignDefaults: {
      ...DEFAULT_SETTINGS.campaignDefaults,
      ...(input.campaignDefaults || {})
    },
    deliverability: {
      ...DEFAULT_SETTINGS.deliverability,
      ...(input.deliverability || {}),
      domainProfiles: {
        ...DEFAULT_SETTINGS.deliverability.domainProfiles,
        ...(input.deliverability?.domainProfiles || {})
      }
    },
    compliance: {
      ...DEFAULT_SETTINGS.compliance,
      ...(input.compliance || {}),
      suppressionList: Array.isArray(input.compliance?.suppressionList)
        ? input.compliance.suppressionList
            .map((item) => String(item || '').trim().toLowerCase())
            .filter(Boolean)
        : DEFAULT_SETTINGS.compliance.suppressionList
    }
  }
}

function detectSenderDomain(email) {
  const safe = String(email || '').toLowerCase()
  const at = safe.lastIndexOf('@')
  if (at < 0) return ''
  return safe.slice(at + 1)
}

async function migrateLegacyPasswords(accounts, store) {
  let changed = false

  for (const account of accounts) {
    if (typeof account.password !== 'string' || !account.password) continue

    const alreadyStored = await getAccountPassword(account.id)
    if (!alreadyStored) {
      await setAccountPassword(account.id, account.password)
    }

    delete account.password
    changed = true
  }

  if (changed) {
    await store.write(DATA_FILES.accounts, accounts)
  }

  return accounts
}

async function migrateLegacyRecipientLists(recipients, store) {
  let changed = false
  const normalized = recipients.map((list) => {
    const fixed = ensureRecipientShape(list)
    if (!Array.isArray(list.recipients) || list.recipients.length !== fixed.recipients.length) {
      changed = true
    }
    return fixed
  })

  if (changed) {
    await store.write(DATA_FILES.recipients, normalized)
  }

  return normalized
}

async function resolveSmtpPassword(account) {
  const stored = await getAccountPassword(account.id)
  if (stored) return stored
  if (typeof account.password === 'string' && account.password) return account.password
  throw new Error(`Missing SMTP password for account: ${account.email}`)
}

export function registerIpcHandlers({ store, campaignManager }) {
  ipcMain.handle('settings:get', async () => {
    const raw = await store.readObject(DATA_FILES.settings)
    const merged = mergeSettings(raw)
    await store.write(DATA_FILES.settings, merged)
    return merged
  })

  ipcMain.handle('settings:update', async (_, payload) => {
    const current = mergeSettings(await store.readObject(DATA_FILES.settings))
    const merged = mergeSettings({
      ...current,
      ...payload,
      campaignDefaults: {
        ...current.campaignDefaults,
        ...(payload?.campaignDefaults || {})
      },
      deliverability: {
        ...current.deliverability,
        ...(payload?.deliverability || {}),
        domainProfiles: {
          ...current.deliverability.domainProfiles,
          ...(payload?.deliverability?.domainProfiles || {})
        }
      },
      compliance: {
        ...current.compliance,
        ...(payload?.compliance || {})
      }
    })
    await store.write(DATA_FILES.settings, merged)
    return merged
  })

  ipcMain.handle('backup:export', async () => {
    const [accounts, templates, recipients, campaignsHistory, settings] = await Promise.all([
      store.read(DATA_FILES.accounts),
      store.read(DATA_FILES.templates),
      store.read(DATA_FILES.recipients),
      store.read(DATA_FILES.campaignsHistory),
      store.readObject(DATA_FILES.settings)
    ])

    const accountsWithPasswords = await Promise.all(
      accounts.map(async (account) => ({
        ...sanitizeAccount(account),
        smtpPassword: (await getAccountPassword(account.id)) || ''
      }))
    )

    return {
      exportedAt: new Date().toISOString(),
      data: {
        accounts: accountsWithPasswords,
        templates,
        recipients,
        campaignsHistory,
        settings: mergeSettings(settings)
      }
    }
  })

  ipcMain.handle('backup:import', async (_, payload) => {
    const data = payload?.data || {}
    const accounts = Array.isArray(data.accounts) ? data.accounts : []
    const templates = Array.isArray(data.templates) ? data.templates : []
    const recipients = Array.isArray(data.recipients) ? data.recipients : []
    const campaignsHistory = Array.isArray(data.campaignsHistory) ? data.campaignsHistory : []
    const settings = mergeSettings(data.settings || {})

    const cleanAccounts = accounts.map((item) => ({
      id: item.id || uuidv4(),
      name: item.name || '',
      email: item.email || '',
      smtp: item.smtp || 'smtp.gmail.com',
      port: Number(item.port || 587),
      secure: Boolean(item.secure)
    }))

    for (let i = 0; i < accounts.length; i += 1) {
      const src = accounts[i]
      const accountId = cleanAccounts[i].id
      if (typeof src.smtpPassword === 'string' && src.smtpPassword.trim().length > 0) {
        await setAccountPassword(accountId, src.smtpPassword.trim())
      }
    }

    const cleanRecipients = recipients.map((list) => ensureRecipientShape(list))

    await Promise.all([
      store.write(DATA_FILES.accounts, cleanAccounts),
      store.write(DATA_FILES.templates, templates),
      store.write(DATA_FILES.recipients, cleanRecipients),
      store.write(DATA_FILES.campaignsHistory, campaignsHistory),
      store.write(DATA_FILES.settings, settings)
    ])

    return true
  })

  ipcMain.handle('accounts:getAll', async () => {
    const accounts = await store.read(DATA_FILES.accounts)
    const migrated = await migrateLegacyPasswords(accounts, store)
    return migrated.map(sanitizeAccount)
  })

  ipcMain.handle('accounts:add', async (_, payload) => {
    if (!payload?.password) {
      throw new Error('SMTP app password is required')
    }

    const accounts = await store.read(DATA_FILES.accounts)
    const accountId = uuidv4()
    const account = {
      id: accountId,
      name: payload.name,
      email: payload.email,
      smtp: payload.smtp,
      port: Number(payload.port),
      secure: Boolean(payload.secure)
    }

    await setAccountPassword(accountId, payload.password)
    accounts.push(account)
    await store.write(DATA_FILES.accounts, accounts)
    return sanitizeAccount(account)
  })

  ipcMain.handle('accounts:update', async (_, payload) => {
    const accounts = await store.read(DATA_FILES.accounts)
    const index = accounts.findIndex((item) => item.id === payload.id)
    if (index < 0) throw new Error('Account not found')

    const next = {
      ...accounts[index],
      name: payload.name,
      email: payload.email,
      smtp: payload.smtp,
      port: Number(payload.port),
      secure: Boolean(payload.secure)
    }
    accounts[index] = next
    await store.write(DATA_FILES.accounts, accounts)

    if (typeof payload.password === 'string' && payload.password.trim().length > 0) {
      await setAccountPassword(payload.id, payload.password.trim())
    }

    return sanitizeAccount(next)
  })

  ipcMain.handle('accounts:delete', async (_, id) => {
    const accounts = await store.read(DATA_FILES.accounts)
    const next = accounts.filter((item) => item.id !== id)
    await deleteAccountPassword(id)
    await store.write(DATA_FILES.accounts, next)
    return true
  })

  ipcMain.handle('accounts:test', async (_, id) => {
    const accounts = await store.read(DATA_FILES.accounts)
    const account = accounts.find((item) => item.id === id)
    if (!account) {
      return { success: false, message: 'Account not found' }
    }

    try {
      const smtpPassword = await resolveSmtpPassword(account)
      const transporter = nodemailer.createTransport({
        host: account.smtp,
        port: account.port,
        secure: account.secure,
        auth: { user: account.email, pass: smtpPassword }
      })
      await transporter.verify()
      return { success: true, message: 'SMTP connection successful' }
    } catch (error) {
      return { success: false, message: error?.message || 'SMTP connection failed' }
    }
  })

  ipcMain.handle('templates:getAll', async () => store.read(DATA_FILES.templates))
  ipcMain.handle('templates:add', async (_, payload) => {
    const templates = await store.read(DATA_FILES.templates)
    const template = {
      id: uuidv4(),
      name: payload.name,
      subject: payload.subject,
      body: payload.body
    }
    templates.push(template)
    await store.write(DATA_FILES.templates, templates)
    return template
  })
  ipcMain.handle('templates:delete', async (_, id) => {
    const templates = await store.read(DATA_FILES.templates)
    const next = templates.filter((item) => item.id !== id)
    await store.write(DATA_FILES.templates, next)
    return true
  })

  ipcMain.handle('recipients:getAll', async () => {
    const recipients = await store.read(DATA_FILES.recipients)
    return migrateLegacyRecipientLists(recipients, store)
  })

  ipcMain.handle('recipients:add', async (_, payload) => {
    const recipients = await store.read(DATA_FILES.recipients)
    const normalized = normalizeRecipientRows(payload)
    const recipientList = {
      id: uuidv4(),
      listName: String(payload.listName || '').trim(),
      emails: normalized.emails,
      recipients: normalized.recipients
    }
    recipients.push(recipientList)
    await store.write(DATA_FILES.recipients, recipients)
    return recipientList
  })

  ipcMain.handle('recipients:update', async (_, payload) => {
    const recipients = await store.read(DATA_FILES.recipients)
    const index = recipients.findIndex((item) => item.id === payload.id)
    if (index < 0) throw new Error('Recipient list not found')

    const normalized = normalizeRecipientRows(payload)
    const updated = {
      ...recipients[index],
      listName: String(payload.listName || '').trim(),
      emails: normalized.emails,
      recipients: normalized.recipients
    }
    recipients[index] = updated
    await store.write(DATA_FILES.recipients, recipients)
    return updated
  })

  ipcMain.handle('recipients:delete', async (_, id) => {
    const recipients = await store.read(DATA_FILES.recipients)
    const next = recipients.filter((item) => item.id !== id)
    await store.write(DATA_FILES.recipients, next)
    return true
  })

  ipcMain.handle('campaign:start', async (_, payload) => {
    const [accounts, templates, recipientLists, rawSettings] = await Promise.all([
      store.read(DATA_FILES.accounts),
      store.read(DATA_FILES.templates),
      store.read(DATA_FILES.recipients),
      store.readObject(DATA_FILES.settings)
    ])
    const settings = mergeSettings(rawSettings)

    const account = accounts.find((item) => item.id === payload.accountId)
    const template = templates.find((item) => item.id === payload.templateId)
    const recipientList = recipientLists.find((item) => item.id === payload.recipientListId)

    if (!account) throw new Error('Account not found')
    if (!template) throw new Error('Template not found')
    if (!recipientList) throw new Error('Recipient list not found')

    const normalizedList = ensureRecipientShape(recipientList)
    if (!normalizedList.emails?.length) throw new Error('Recipient list has no emails')

    const smtpPassword = await resolveSmtpPassword(account)
    const senderDomain = detectSenderDomain(account.email)
    const profileDelay = settings.deliverability.domainProfiles[senderDomain]?.minDelayMs ?? 0

    const options = {
      ...settings.campaignDefaults,
      ...(payload.options || {}),
      minDomainDelayMs: profileDelay,
      suppressionList: settings.compliance.suppressionList || [],
      complianceFooterHtml: settings.compliance.footerHtml || '',
      appendComplianceFooter: Boolean(settings.compliance.appendFooter),
      unsubscribeUrl: settings.compliance.unsubscribeUrl || ''
    }

    return campaignManager.start({
      account,
      smtpPassword,
      template,
      recipientList: normalizedList,
      options
    })
  })

  ipcMain.handle('campaign:stop', async (_, payload) => {
    const result = campaignManager.stop(payload.campaignId)
    if (!result) throw new Error('Campaign not found')
    return result
  })

  ipcMain.handle('campaign:stopAll', async () => campaignManager.stopAll())

  ipcMain.handle('campaign:pause', async (_, payload) => {
    const result = campaignManager.pause(payload.campaignId)
    if (!result) throw new Error('Campaign not found or not running')
    return result
  })

  ipcMain.handle('campaign:resume', async (_, payload) => {
    const result = campaignManager.resume(payload.campaignId)
    if (!result) throw new Error('Campaign not found or not paused')
    return result
  })

  ipcMain.handle('campaign:status', async () => campaignManager.getActiveStates())

  ipcMain.handle('campaign:history', async () => {
    const history = await store.read(DATA_FILES.campaignsHistory)
    return [...history].reverse()
  })

  ipcMain.handle('campaign:results', async (_, payload) => {
    const inMemory = campaignManager.getCampaignResults(payload.campaignId)
    if (inMemory) {
      return {
        campaignId: payload.campaignId,
        csv: inMemory.csv,
        logs: inMemory.logs
      }
    }

    const history = await store.read(DATA_FILES.campaignsHistory)
    const record = history.find((item) => item.campaignId === payload.campaignId)
    if (!record) throw new Error('Campaign results not found')

    return {
      campaignId: payload.campaignId,
      csv: buildCsv(record.logs),
      logs: record.logs || []
    }
  })
}
