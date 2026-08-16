import { useCallback, useEffect, useMemo, useRef } from 'react'
import { AgGridReact } from 'ag-grid-react'
import type { ColDef, GridApi, GridReadyEvent, ValueFormatterParams } from 'ag-grid-community'
import 'ag-grid-community/styles/ag-grid.css'
import 'ag-grid-community/styles/ag-theme-alpine.css'
import { useMarketStore } from '../store/marketStore'
import type { Quote } from '../store/types'

const priceFormatter = (params: ValueFormatterParams<Quote, number>): string =>
  typeof params.value === 'number' ? params.value.toFixed(2) : ''

const pctFormatter = (params: ValueFormatterParams<Quote, number>): string =>
  typeof params.value === 'number' ? `${params.value >= 0 ? '+' : ''}${params.value.toFixed(2)}%` : ''

const volumeFormatter = (params: ValueFormatterParams<Quote, number>): string =>
  typeof params.value === 'number' ? params.value.toLocaleString() : ''

const directionClass = (params: { data?: Quote }): string => (params.data && params.data.change < 0 ? 'neg' : 'pos')

const columnDefs: ColDef<Quote>[] = [
  { field: 'symbol', headerName: 'Symbol', pinned: 'left', width: 110, cellClass: 'mono' },
  {
    field: 'price',
    headerName: 'Last',
    width: 100,
    valueFormatter: priceFormatter,
    cellClass: directionClass,
    enableCellChangeFlash: true
  },
  {
    field: 'change',
    headerName: 'Chg',
    width: 90,
    valueFormatter: priceFormatter,
    cellClass: directionClass,
    enableCellChangeFlash: true
  },
  {
    field: 'changePct',
    headerName: 'Chg%',
    width: 90,
    valueFormatter: pctFormatter,
    cellClass: directionClass,
    enableCellChangeFlash: true
  },
  { field: 'bid', headerName: 'Bid', width: 90, valueFormatter: priceFormatter, enableCellChangeFlash: true },
  { field: 'ask', headerName: 'Ask', width: 90, valueFormatter: priceFormatter, enableCellChangeFlash: true },
  { field: 'volume', headerName: 'Volume', width: 120, valueFormatter: volumeFormatter }
]

export default function Watchlist(): JSX.Element {
  const setSelectedSymbol = useMarketStore((state) => state.setSelectedSymbol)
  const unsubscribeRef = useRef<(() => void) | null>(null)

  const onGridReady = useCallback((event: GridReadyEvent<Quote>) => {
    const api: GridApi<Quote> = event.api
    let previous = useMarketStore.getState().quotes
    api.applyTransaction({ add: Object.values(previous) })

    unsubscribeRef.current = useMarketStore.subscribe(
      (state) => state.quotes,
      (quotes) => {
        const toAdd: Quote[] = []
        const toUpdate: Quote[] = []
        for (const symbol in quotes) {
          if (quotes[symbol] === previous[symbol]) continue
          if (api.getRowNode(symbol)) toUpdate.push(quotes[symbol])
          else toAdd.push(quotes[symbol])
        }
        previous = quotes
        if (toAdd.length || toUpdate.length) api.applyTransaction({ add: toAdd, update: toUpdate })
      }
    )
  }, [])

  useEffect(() => {
    return () => unsubscribeRef.current?.()
  }, [])

  const defaultColDef = useMemo<ColDef<Quote>>(() => ({ sortable: true, resizable: true }), [])

  return (
    <div className="ag-theme-alpine-dark dd-grid watchlist">
      <AgGridReact<Quote>
        columnDefs={columnDefs}
        defaultColDef={defaultColDef}
        getRowId={(params) => params.data.symbol}
        onGridReady={onGridReady}
        onRowClicked={(event) => event.data && setSelectedSymbol(event.data.symbol)}
        animateRows={false}
        rowSelection="single"
      />
    </div>
  )
}
