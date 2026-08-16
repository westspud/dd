import { useEffect, useRef } from 'react'
import {
  createChart,
  ColorType,
  CrosshairMode,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp
} from 'lightweight-charts'
import { useMarketStore } from '../store/marketStore'
import type { Bar } from '../store/types'

function toLwcBar(bar: Bar): { time: UTCTimestamp; open: number; high: number; low: number; close: number } {
  return { time: bar.time as UTCTimestamp, open: bar.open, high: bar.high, low: bar.low, close: bar.close }
}

export default function ChartPanel(): JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartApiRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const symbol = useMarketStore((state) => state.selectedSymbol)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const chart = createChart(container, {
      width: container.clientWidth,
      height: container.clientHeight,
      layout: { background: { type: ColorType.Solid, color: '#0a0a0a' }, textColor: '#d9c9a3' },
      grid: { vertLines: { color: '#181818' }, horzLines: { color: '#181818' } },
      crosshair: { mode: CrosshairMode.Normal },
      timeScale: { timeVisible: true, secondsVisible: true, borderColor: '#333333' },
      rightPriceScale: { borderColor: '#333333' }
    })
    const series = chart.addCandlestickSeries({
      upColor: '#16c784',
      downColor: '#ea3943',
      wickUpColor: '#16c784',
      wickDownColor: '#ea3943',
      borderVisible: false
    })

    chartApiRef.current = chart
    seriesRef.current = series

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      chart.resize(entry.contentRect.width, entry.contentRect.height)
    })
    resizeObserver.observe(container)

    return () => {
      resizeObserver.disconnect()
      chart.remove()
      chartApiRef.current = null
      seriesRef.current = null
    }
  }, [])

  useEffect(() => {
    const series = seriesRef.current
    if (!series) return

    let loaded = false
    const applyBars = (bars: Bar[] | undefined): void => {
      if (!bars || bars.length === 0) return
      if (!loaded) {
        series.setData(bars.map(toLwcBar))
        loaded = true
      } else {
        series.update(toLwcBar(bars[bars.length - 1]))
      }
    }

    applyBars(useMarketStore.getState().candles[symbol])

    const unsubscribe = useMarketStore.subscribe((state) => state.candles[symbol], applyBars)
    return unsubscribe
  }, [symbol])

  return (
    <div className="chart-panel">
      <div className="chart-panel__header">
        <span className="chart-panel__symbol">{symbol}</span>
        <span className="chart-panel__sub">5s bars · simulated feed</span>
      </div>
      <div ref={containerRef} className="chart-panel__canvas" />
    </div>
  )
}
