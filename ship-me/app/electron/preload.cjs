const { contextBridge } = require('electron')

contextBridge.exposeInMainWorld('shipmeDesktop', { platform: process.platform })
