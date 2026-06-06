import fs from 'node:fs/promises'
import path from 'node:path'

const FILE_DEFAULTS = {
  'accounts.json': [],
  'templates.json': [],
  'recipients.json': [],
  'campaigns-history.json': [],
  'settings.json': {}
}

export class FileStore {
  constructor(baseDir) {
    this.baseDir = baseDir
  }

  getPath(fileName) {
    return path.join(this.baseDir, fileName)
  }

  async ensure() {
    await fs.mkdir(this.baseDir, { recursive: true })
    await Promise.all(
      Object.entries(FILE_DEFAULTS).map(async ([fileName, defaultValue]) => {
        const filePath = this.getPath(fileName)
        try {
          await fs.access(filePath)
        } catch {
          await fs.writeFile(filePath, JSON.stringify(defaultValue, null, 2), 'utf-8')
        }
      })
    )
  }

  async read(fileName) {
    const filePath = this.getPath(fileName)
    const raw = await fs.readFile(filePath, 'utf-8')
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  async readObject(fileName) {
    const filePath = this.getPath(fileName)
    const raw = await fs.readFile(filePath, 'utf-8')
    try {
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
    } catch {
      return {}
    }
  }

  async write(fileName, data) {
    const filePath = this.getPath(fileName)
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8')
  }
}

export const DATA_FILES = {
  accounts: 'accounts.json',
  templates: 'templates.json',
  recipients: 'recipients.json',
  campaignsHistory: 'campaigns-history.json',
  settings: 'settings.json'
}
