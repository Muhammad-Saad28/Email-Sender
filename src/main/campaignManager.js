import nodemailer from 'nodemailer'
import { v4 as uuidv4 } from 'uuid'

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function toNumber(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function sanitizeString(value) {
  return String(value || '').trim()
}

function getTemplateValue(variables, key) {
  if (!key) return ''

  const parts = key.split('.')
  let current = variables
  for (const part of parts) {
    if (current == null) return ''
    current = current[part]
  }
  return current == null ? '' : String(current)
}

function applyTemplateVariables(input, variables) {
  return String(input || '').replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, token) =>
    getTemplateValue(variables, token)
  )
}

function hasHtmlTags(value) {
  return /<[^>]+>/.test(String(value || ''))
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function prepareBodyVariants(body) {
  const raw = String(body || '')
  if (hasHtmlTags(raw)) {
    return { html: raw, text: undefined }
  }

  const normalized = raw.replace(/\r\n/g, '\n')
  const html = `<div style="font-family:Arial,sans-serif;white-space:pre-line;">${escapeHtml(normalized)}</div>`
  return { html, text: normalized }
}

function normalizeRecipientRows(recipientList) {
  const rows = Array.isArray(recipientList?.recipients) ? recipientList.recipients : []
  if (rows.length > 0) {
    return rows
      .map((row) => ({
        email: sanitizeString(row.email).toLowerCase(),
        variables: typeof row.variables === 'object' && row.variables ? row.variables : {}
      }))
      .filter((row) => row.email.length > 0)
  }

  const legacyEmails = Array.isArray(recipientList?.emails) ? recipientList.emails : []
  return legacyEmails
    .map((email) => sanitizeString(email).toLowerCase())
    .filter((email) => email.length > 0)
    .map((email) => ({ email, variables: {} }))
}

function buildCampaignOptions(input) {
  const sendDelayMs = Math.max(250, toNumber(input?.sendDelayMs, 3000))
  const maxRetries = Math.max(0, toNumber(input?.maxRetries, 2))
  const batchSize = Math.max(0, toNumber(input?.batchSize, 0))
  const batchPauseMs = Math.max(0, toNumber(input?.batchPauseMs, 0))
  const jitterMs = Math.max(0, toNumber(input?.jitterMs, 0))
  const dryRun = Boolean(input?.dryRun)
  const minDomainDelayMs = Math.max(0, toNumber(input?.minDomainDelayMs, 0))
  const suppressionList = Array.isArray(input?.suppressionList)
    ? input.suppressionList.map((item) => sanitizeString(item).toLowerCase()).filter(Boolean)
    : []
  const complianceFooterHtml = sanitizeString(input?.complianceFooterHtml)
  const appendComplianceFooter = Boolean(input?.appendComplianceFooter)
  const unsubscribeUrl = sanitizeString(input?.unsubscribeUrl)

  return {
    sendDelayMs,
    maxRetries,
    batchSize,
    batchPauseMs,
    jitterMs,
    minDomainDelayMs,
    suppressionList,
    complianceFooterHtml,
    appendComplianceFooter,
    unsubscribeUrl,
    dryRun
  }
}

function shouldRetry(error) {
  const retryableCodes = new Set([
    'ETIMEDOUT',
    'ECONNECTION',
    'ECONNRESET',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'EPIPE'
  ])

  if (retryableCodes.has(error?.code)) return true
  const responseCode = Number(error?.responseCode)
  if (Number.isFinite(responseCode) && responseCode >= 500) return true
  return false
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
  for (const item of records) {
    lines.push(
      [
        item.campaignId,
        item.email,
        item.status,
        item.attempts,
        item.error || '',
        item.subject,
        item.timestamp,
        item.dryRun ? 'true' : 'false',
        JSON.stringify(item.variables || {})
      ]
        .map(escape)
        .join(',')
    )
  }
  return lines.join('\n')
}

export class CampaignManager {
  constructor({ onProgress, onFinished }) {
    this.onProgress = onProgress
    this.onFinished = onFinished
    this.campaigns = new Map()
    this.completedCache = new Map()
  }

  start({ account, smtpPassword, template, recipientList, options }) {
    const campaignId = uuidv4()
    const recipients = normalizeRecipientRows(recipientList)
    const transporter = nodemailer.createTransport({
      host: account.smtp,
      port: account.port,
      secure: account.secure,
      auth: { user: account.email, pass: smtpPassword }
    })

    const campaign = {
      campaignId,
      accountId: account.id,
      templateId: template.id,
      recipientListId: recipientList.id,
      status: 'running',
      total: recipients.length,
      sent: 0,
      failed: 0,
      skipped: 0,
      currentIndex: 0,
      stopRequested: false,
      pauseRequested: false,
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      completedAt: null,
      transporter,
      account,
      template,
      recipients,
      options: buildCampaignOptions(options),
      logs: []
    }

    this.campaigns.set(campaignId, campaign)
    this.emit(campaign)
    this.runCampaign(campaign).catch((error) => {
      campaign.status = 'stopped'
      campaign.updatedAt = new Date().toISOString()
      campaign.logs.push({
        campaignId,
        email: '',
        status: 'failed',
        attempts: 1,
        error: error?.message || 'Campaign crashed unexpectedly',
        subject: campaign.template.subject || '',
        timestamp: new Date().toISOString(),
        dryRun: campaign.options.dryRun,
        variables: {}
      })
      campaign.failed += 1
      this.emit(campaign)
      this.finalizeCampaign(campaign)
    })

    return this.toState(campaign)
  }

  stop(campaignId) {
    const campaign = this.campaigns.get(campaignId)
    if (!campaign) return null

    campaign.stopRequested = true
    campaign.pauseRequested = false
    campaign.status = 'stopped'
    campaign.updatedAt = new Date().toISOString()
    this.emit(campaign)
    return this.toState(campaign)
  }

  pause(campaignId) {
    const campaign = this.campaigns.get(campaignId)
    if (!campaign || campaign.status !== 'running') return null

    campaign.pauseRequested = true
    campaign.status = 'paused'
    campaign.updatedAt = new Date().toISOString()
    this.emit(campaign)
    return this.toState(campaign)
  }

  resume(campaignId) {
    const campaign = this.campaigns.get(campaignId)
    if (!campaign || campaign.status !== 'paused') return null

    campaign.pauseRequested = false
    campaign.status = 'running'
    campaign.updatedAt = new Date().toISOString()
    this.emit(campaign)
    return this.toState(campaign)
  }

  stopAll() {
    const stopped = []
    for (const campaign of this.campaigns.values()) {
      if (campaign.status === 'running' || campaign.status === 'paused') {
        campaign.stopRequested = true
        campaign.pauseRequested = false
        campaign.status = 'stopped'
        campaign.updatedAt = new Date().toISOString()
        this.emit(campaign)
        stopped.push(this.toState(campaign))
      }
    }
    return stopped
  }

  getAllStates() {
    return Array.from(this.campaigns.values()).map((campaign) => this.toState(campaign))
  }

  getActiveStates() {
    return Array.from(this.campaigns.values())
      .filter((campaign) => campaign.status === 'running' || campaign.status === 'paused')
      .map((campaign) => this.toState(campaign))
  }

  getCampaignResults(campaignId) {
    const campaign = this.campaigns.get(campaignId)
    if (campaign) {
      return {
        campaignId,
        logs: campaign.logs,
        csv: buildCsv(campaign.logs)
      }
    }

    const cached = this.completedCache.get(campaignId)
    if (!cached) return null
    return {
      campaignId,
      logs: cached.logs,
      csv: buildCsv(cached.logs)
    }
  }

  async runCampaign(campaign) {
    if (campaign.options.dryRun) {
      await campaign.transporter.verify()
    }

    while (campaign.currentIndex < campaign.total) {
      if (campaign.stopRequested) break

      while (campaign.pauseRequested && !campaign.stopRequested) {
        await delay(300)
      }
      if (campaign.stopRequested) break

      const row = campaign.recipients[campaign.currentIndex]
      const templateVariables = {
        ...row.variables,
        email: row.email
      }
      const personalizedSubject = applyTemplateVariables(campaign.template.subject, templateVariables)
      let personalizedBody = applyTemplateVariables(campaign.template.body, templateVariables)

      if (campaign.options.appendComplianceFooter && campaign.options.complianceFooterHtml) {
        const footer = campaign.options.complianceFooterHtml.replace(
          /\{\{\s*unsubscribeUrl\s*\}\}/g,
          campaign.options.unsubscribeUrl || '#'
        )
        personalizedBody = `${personalizedBody}<hr style="margin:20px 0;border:0;border-top:1px solid #ddd;" />${footer}`
      }

      const variants = prepareBodyVariants(personalizedBody)

      if (campaign.options.suppressionList.includes(row.email)) {
        campaign.skipped += 1
        campaign.logs.push({
          campaignId: campaign.campaignId,
          email: row.email,
          status: 'suppressed',
          attempts: 0,
          error: 'Skipped by suppression list',
          subject: personalizedSubject,
          timestamp: new Date().toISOString(),
          dryRun: campaign.options.dryRun,
          variables: row.variables
        })
        campaign.currentIndex += 1
        campaign.updatedAt = new Date().toISOString()
        this.emit(campaign)
        continue
      }

      const result = await this.sendWithRetry({
        campaign,
        recipientEmail: row.email,
        subject: personalizedSubject,
        html: variants.html,
        text: variants.text
      })

      if (result.ok) {
        campaign.sent += 1
      } else {
        campaign.failed += 1
      }

      campaign.logs.push({
        campaignId: campaign.campaignId,
        email: row.email,
        status: result.ok ? 'sent' : 'failed',
        attempts: result.attempts,
        error: result.error,
        subject: personalizedSubject,
        timestamp: new Date().toISOString(),
        dryRun: campaign.options.dryRun,
        variables: row.variables
      })

      campaign.currentIndex += 1
      campaign.updatedAt = new Date().toISOString()
      this.emit(campaign)

      const hasMore = campaign.currentIndex < campaign.total
      if (hasMore && !campaign.stopRequested) {
        const processed = campaign.currentIndex
        const shouldPauseBatch =
          campaign.options.batchSize > 0 &&
          campaign.options.batchPauseMs > 0 &&
          processed % campaign.options.batchSize === 0

        if (shouldPauseBatch) {
          await delay(campaign.options.batchPauseMs)
        } else {
          const jitter = campaign.options.jitterMs > 0 ? Math.floor(Math.random() * campaign.options.jitterMs) : 0
          const computedDelay = Math.max(
            campaign.options.sendDelayMs + jitter,
            campaign.options.minDomainDelayMs
          )
          await delay(computedDelay)
        }
      }
    }

    if (campaign.stopRequested) {
      campaign.status = 'stopped'
    } else if (campaign.currentIndex >= campaign.total) {
      campaign.status = 'completed'
    }

    campaign.updatedAt = new Date().toISOString()
    campaign.completedAt = new Date().toISOString()
    this.emit(campaign)
    this.finalizeCampaign(campaign)
  }

  async sendWithRetry({ campaign, recipientEmail, subject, html, text }) {
    if (campaign.options.dryRun) {
      return { ok: true, attempts: 1, error: null }
    }

    const maxAttempts = campaign.options.maxRetries + 1
    let attempts = 0
    let lastError = null

    while (attempts < maxAttempts) {
      attempts += 1
      try {
        await campaign.transporter.sendMail({
          from: `"${campaign.account.name}" <${campaign.account.email}>`,
          to: recipientEmail,
          subject,
          html,
          text
        })
        return { ok: true, attempts, error: null }
      } catch (error) {
        lastError = error
        const canRetry = attempts < maxAttempts && shouldRetry(error)
        if (!canRetry) break
        const backoffMs = Math.min(10000, campaign.options.sendDelayMs * 2 ** (attempts - 1))
        await delay(backoffMs)
      }
    }

    return {
      ok: false,
      attempts,
      error: lastError?.message || 'SMTP send failed'
    }
  }

  finalizeCampaign(campaign) {
    this.completedCache.set(campaign.campaignId, {
      logs: [...campaign.logs]
    })

    if (typeof this.onFinished === 'function') {
      this.onFinished({
        ...this.toState(campaign),
        startedAt: campaign.startedAt,
        completedAt: campaign.completedAt,
        options: campaign.options,
        logs: campaign.logs
      })
    }
  }

  toState(campaign) {
    return {
      campaignId: campaign.campaignId,
      accountId: campaign.accountId,
      templateId: campaign.templateId,
      recipientListId: campaign.recipientListId,
      status: campaign.status,
      total: campaign.total,
      sent: campaign.sent,
      failed: campaign.failed,
      skipped: campaign.skipped,
      currentIndex: campaign.currentIndex,
      startedAt: campaign.startedAt,
      updatedAt: campaign.updatedAt,
      completedAt: campaign.completedAt,
      options: campaign.options
    }
  }

  emit(campaign) {
    this.onProgress(this.toState(campaign))
  }
}
