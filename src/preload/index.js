import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('api', {
  accounts: {
    getAll: () => ipcRenderer.invoke('accounts:getAll'),
    add: (data) => ipcRenderer.invoke('accounts:add', data),
    update: (data) => ipcRenderer.invoke('accounts:update', data),
    delete: (id) => ipcRenderer.invoke('accounts:delete', id),
    test: (id) => ipcRenderer.invoke('accounts:test', id)
  },
  templates: {
    getAll: () => ipcRenderer.invoke('templates:getAll'),
    add: (data) => ipcRenderer.invoke('templates:add', data),
    delete: (id) => ipcRenderer.invoke('templates:delete', id)
  },
  recipients: {
    getAll: () => ipcRenderer.invoke('recipients:getAll'),
    add: (data) => ipcRenderer.invoke('recipients:add', data),
    update: (data) => ipcRenderer.invoke('recipients:update', data),
    delete: (id) => ipcRenderer.invoke('recipients:delete', id)
  },
  campaigns: {
    start: (data) => ipcRenderer.invoke('campaign:start', data),
    stop: (campaignId) => ipcRenderer.invoke('campaign:stop', { campaignId }),
    stopAll: () => ipcRenderer.invoke('campaign:stopAll'),
    pause: (campaignId) => ipcRenderer.invoke('campaign:pause', { campaignId }),
    resume: (campaignId) => ipcRenderer.invoke('campaign:resume', { campaignId }),
    status: () => ipcRenderer.invoke('campaign:status'),
    history: () => ipcRenderer.invoke('campaign:history'),
    results: (campaignId) => ipcRenderer.invoke('campaign:results', { campaignId })
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (data) => ipcRenderer.invoke('settings:update', data)
  },
  backup: {
    export: () => ipcRenderer.invoke('backup:export'),
    import: (data) => ipcRenderer.invoke('backup:import', data)
  },
  onCampaignProgress: (callback) => {
    const listener = (_, data) => callback(data)
    ipcRenderer.on('campaign:progress', listener)
    return () => ipcRenderer.removeListener('campaign:progress', listener)
  }
})
