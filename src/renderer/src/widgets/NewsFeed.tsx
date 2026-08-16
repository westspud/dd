import { useMarketStore } from '../store/marketStore'

export default function NewsFeed(): JSX.Element {
  const news = useMarketStore((state) => state.news)
  const setSelectedSymbol = useMarketStore((state) => state.setSelectedSymbol)

  return (
    <div className="news-feed">
      {news.length === 0 && <div className="news-feed__empty">Waiting for headlines…</div>}
      {news.map((item) => (
        <button key={item.id} className="news-feed__item" onClick={() => setSelectedSymbol(item.symbol)}>
          <span className="news-feed__time">{new Date(item.ts).toLocaleTimeString()}</span>
          <span className="news-feed__symbol">{item.symbol}</span>
          <span className="news-feed__headline">{item.headline}</span>
        </button>
      ))}
    </div>
  )
}
