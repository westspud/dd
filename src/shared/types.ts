export interface Quote {
  symbol: string
  price: number
  prevClose: number
  change: number
  changePct: number
  bid: number
  ask: number
  volume: number
  dir: 'up' | 'down' | 'flat'
  ts: number
}

export interface Bar {
  time: number
  open: number
  high: number
  low: number
  close: number
}

export interface NewsItem {
  id: string
  ts: number
  symbol: string
  headline: string
}

export type FeedMessage =
  | { type: 'snapshot'; quotes: Quote[]; candles: Record<string, Bar[]>; news: NewsItem[] }
  | { type: 'quote'; quote: Quote }
  | { type: 'bar'; symbol: string; bar: Bar }
  | { type: 'news'; item: NewsItem }
