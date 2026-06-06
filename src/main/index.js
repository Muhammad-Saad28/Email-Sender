import { app, BrowserWindow } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DATA_FILES, FileStore } from './fileStore.js'
import { CampaignManager } from './campaignManager.js'
import { registerIpcHandlers } from './ipcHandlers.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

let mainWindow = null

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1260,
    height: 840,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#f3f4f6',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    await mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    await mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  const store = new FileStore(app.getPath('userData'))
  await store.ensure()

  const campaignManager = new CampaignManager({
    onProgress: (state) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('campaign:progress', state)
      }
    },
    onFinished: async (record) => {
      try {
        const history = await store.read(DATA_FILES.campaignsHistory)
        history.push(record)
        await store.write(DATA_FILES.campaignsHistory, history)
      } catch {
        // Ignore history persistence failures to keep campaigns running.
      }
    }
  })

  registerIpcHandlers({ store, campaignManager })
  await createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
