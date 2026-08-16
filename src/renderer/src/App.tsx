import Workspace from './layout/Workspace'
import { useMarketStore } from './store/marketStore'

export default function App(): JSX.Element {
  const connected = useMarketStore((state) => state.connected)

  return (
    <div className="app">
      <header className="app__toolbar">
        <div className="app__brand">DD TERMINAL</div>
        <div className="app__status">
          <span className={`app__dot ${connected ? 'app__dot--live' : 'app__dot--offline'}`} />
          {connected ? 'LIVE' : 'CONNECTING…'}
        </div>
        <div className="app__disclaimer">SIMULATED DATA — NOT REAL MARKET PRICES</div>
      </header>
      <main className="app__body">
        <Workspace />
      </main>
    </div>
  )
}
