import { contextBridge } from 'electron'
import { FEED_PORT } from '../shared/constants'

const api = {
  feedPort: FEED_PORT
}

contextBridge.exposeInMainWorld('api', api)

export type ExposedApi = typeof api
