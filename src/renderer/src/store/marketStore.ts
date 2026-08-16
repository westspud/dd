import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import type { Quote, Bar, NewsItem, FeedMessage } from './types'

interface MarketState {
  connected: boolean
  quotes: Record<string, Quote>
  candles: Record<string, Bar[]>
  news: NewsItem[]
  selectedSymbol: string
  setSelectedSymbol: (symbol: string) => void
}

type Setter = (partial: Partial<MarketState> | ((state: MarketState) => Partial<MarketState>)) => void

const RECONNECT_DELAY_MS = 1500

export const useMarketStore = create<MarketState>()(
  subscribeWithSelector((set) => {
    connect(set)
    return {
      connected: false,
      quotes: {},
      candles: {},
      news: [],
      selectedSymbol: 'AAPL',
      setSelectedSymbol: (symbol) => set({ selectedSymbol: symbol })
    }
  })
)

function connect(set: Setter): void {
  const socket = new WebSocket(`ws://127.0.0.1:${window.api.feedPort}`)

  socket.onopen = () => set({ connected: true })

  socket.onmessage = (event) => {
    const message = JSON.parse(event.data as string) as FeedMessage
    switch (message.type) {
      case 'snapshot': {
        const quotes: Record<string, Quote> = {}
        for (const quote of message.quotes) quotes[quote.symbol] = quote
        set({ quotes, candles: message.candles, news: message.news })
        break
      }
      case 'quote': {
        set((state) => ({ quotes: { ...state.quotes, [message.quote.symbol]: message.quote } }))
        break
      }
      case 'bar': {
        set((state) => {
          const existing = state.candles[message.symbol] ?? []
          const last = existing[existing.length - 1]
          const next =
            last && last.time === message.bar.time
              ? [...existing.slice(0, -1), message.bar]
              : [...existing, message.bar]
          return { candles: { ...state.candles, [message.symbol]: next } }
        })
        break
      }
      case 'news': {
        set((state) => ({ news: [message.item, ...state.news].slice(0, 50) }))
        break
      }
    }
  }

  socket.onclose = () => {
    set({ connected: false })
    setTimeout(() => connect(set), RECONNECT_DELAY_MS)
  }

  socket.onerror = () => {
    socket.close()
  }
}
