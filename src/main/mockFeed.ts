import { WebSocketServer, WebSocket } from 'ws'
import type { Quote, Bar, NewsItem, FeedMessage } from '../shared/types'

const SYMBOLS: Array<{ symbol: string; price: number }> = [
  { symbol: 'AAPL', price: 227.5 },
  { symbol: 'MSFT', price: 415.2 },
  { symbol: 'GOOGL', price: 175.8 },
  { symbol: 'AMZN', price: 186.4 },
  { symbol: 'NVDA', price: 118.9 },
  { symbol: 'TSLA', price: 245.6 },
  { symbol: 'JPM', price: 215.3 },
  { symbol: 'XOM', price: 118.2 }
]

const BAR_SECONDS = 5
const HISTORY_BARS = 300
const NEWS_TEMPLATES = [
  'reports better-than-expected quarterly results',
  'announces new product roadmap',
  'shares move on analyst upgrade',
  'gains after positive sector outlook',
  'slips on broader market weakness',
  'announces executive leadership change',
  'unveils expanded buyback program',
  'trades higher amid heavy volume',
  'faces regulatory scrutiny in key market',
  'shares volatile after guidance update'
]

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

class SymbolState {
  quote: Quote
  bars: Bar[] = []
  private currentBarStart = 0

  constructor(symbol: string, startPrice: number) {
    this.quote = {
      symbol,
      price: startPrice,
      prevClose: startPrice,
      change: 0,
      changePct: 0,
      bid: startPrice - 0.02,
      ask: startPrice + 0.02,
      volume: Math.floor(randomBetween(50_000, 500_000)),
      dir: 'flat',
      ts: Date.now()
    }
    this.seedHistory(startPrice)
  }

  private seedHistory(startPrice: number): void {
    const now = Math.floor(Date.now() / 1000)
    const start = now - HISTORY_BARS * BAR_SECONDS
    let price = startPrice
    for (let i = 0; i < HISTORY_BARS; i++) {
      const time = start + i * BAR_SECONDS
      const open = price
      const drift = randomBetween(-0.004, 0.004)
      const close = Math.max(0.01, open * (1 + drift))
      const high = Math.max(open, close) * (1 + randomBetween(0, 0.002))
      const low = Math.min(open, close) * (1 - randomBetween(0, 0.002))
      this.bars.push({ time, open, high, low, close })
      price = close
    }
    this.quote.price = price
    this.quote.prevClose = startPrice
    this.quote.bid = price - 0.02
    this.quote.ask = price + 0.02
    this.currentBarStart = start + (HISTORY_BARS - 1) * BAR_SECONDS
  }

  tick(): { quote: Quote; bar: Bar } {
    const prev = this.quote.price
    const volatility = 0.0018
    const next = Math.max(0.5, prev * (1 + randomBetween(-volatility, volatility)))
    const dir: Quote['dir'] = next > prev ? 'up' : next < prev ? 'down' : 'flat'

    this.quote = {
      ...this.quote,
      price: next,
      change: next - this.quote.prevClose,
      changePct: ((next - this.quote.prevClose) / this.quote.prevClose) * 100,
      bid: next - randomBetween(0.01, 0.04),
      ask: next + randomBetween(0.01, 0.04),
      volume: this.quote.volume + Math.floor(randomBetween(100, 5000)),
      dir,
      ts: Date.now()
    }

    const nowBucket = Math.floor(Date.now() / 1000 / BAR_SECONDS) * BAR_SECONDS
    let bar = this.bars[this.bars.length - 1]
    if (!bar || nowBucket > this.currentBarStart) {
      bar = { time: nowBucket, open: prev, high: next, low: next, close: next }
      this.bars.push(bar)
      if (this.bars.length > HISTORY_BARS) this.bars.shift()
      this.currentBarStart = nowBucket
    } else {
      bar.high = Math.max(bar.high, next)
      bar.low = Math.min(bar.low, next)
      bar.close = next
    }

    return { quote: this.quote, bar }
  }
}

export class MockFeedServer {
  private wss: WebSocketServer
  private states = new Map<string, SymbolState>()
  private news: NewsItem[] = []
  private tickTimer: NodeJS.Timeout
  private newsTimer: NodeJS.Timeout | null = null

  constructor(port: number) {
    for (const s of SYMBOLS) this.states.set(s.symbol, new SymbolState(s.symbol, s.price))

    this.wss = new WebSocketServer({ port, host: '127.0.0.1' })
    this.wss.on('connection', (socket) => this.handleConnection(socket))

    this.tickTimer = setInterval(() => this.tick(), 350)
    this.scheduleNews()
  }

  private handleConnection(socket: WebSocket): void {
    const snapshot: FeedMessage = {
      type: 'snapshot',
      quotes: Array.from(this.states.values()).map((s) => s.quote),
      candles: Object.fromEntries(Array.from(this.states.entries()).map(([sym, s]) => [sym, s.bars])),
      news: this.news
    }
    socket.send(JSON.stringify(snapshot))
  }

  private broadcast(message: FeedMessage): void {
    const payload = JSON.stringify(message)
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(payload)
    }
  }

  private tick(): void {
    for (const state of this.states.values()) {
      if (Math.random() > 0.65) continue
      const { quote, bar } = state.tick()
      this.broadcast({ type: 'quote', quote })
      this.broadcast({ type: 'bar', symbol: quote.symbol, bar })
    }
  }

  private scheduleNews(): void {
    const delay = randomBetween(4000, 10000)
    this.newsTimer = setTimeout(() => {
      const symbols = Array.from(this.states.keys())
      const symbol = symbols[Math.floor(Math.random() * symbols.length)]
      const headline = NEWS_TEMPLATES[Math.floor(Math.random() * NEWS_TEMPLATES.length)]
      const item: NewsItem = {
        id: `${Date.now()}-${symbol}`,
        ts: Date.now(),
        symbol,
        headline: `${symbol} ${headline}`
      }
      this.news = [item, ...this.news].slice(0, 50)
      this.broadcast({ type: 'news', item })
      this.scheduleNews()
    }, delay)
  }

  close(): void {
    clearInterval(this.tickTimer)
    if (this.newsTimer) clearTimeout(this.newsTimer)
    this.wss.close()
  }
}
