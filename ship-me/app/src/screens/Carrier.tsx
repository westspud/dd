import { useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Gavel, Search, Truck } from 'lucide-react'
import { MODE_INFO, SHIPPING_MODES, type ShipmentPhase, type ShippingMode } from '@shipme/shared'
import { api, type MarketFilters } from '../api'
import { Empty, ErrorNote, ModeIcon, Spinner } from '../ui/bits'
import { Field, ProvinceSelect } from '../ui/fields'
import { ShipmentCard } from '../ui/ShipmentCard'

export function Market() {
  const [filters, setFilters] = useState<MarketFilters>({ sort: 'closing' })
  const q = useQuery({
    queryKey: ['shipments', 'market', filters],
    queryFn: () => api.list('market', filters),
    refetchInterval: 60_000
  })
  const set = (patch: Partial<MarketFilters>) => setFilters((f) => ({ ...f, ...patch }))

  return (
    <div className="page">
      <h1 className="page-title">Find loads</h1>
      <p className="muted lead">Open auctions across Indonesia. Exact addresses are shared with the carrier who wins.</p>
      <div className="filters card">
        <div className="chips" role="radiogroup" aria-label="Shipping method">
          <button role="radio" aria-checked={!filters.mode} className="chip-toggle" onClick={() => set({ mode: undefined })}>
            All methods
          </button>
          {SHIPPING_MODES.map((m: ShippingMode) => (
            <button key={m} role="radio" aria-checked={filters.mode === m} className="chip-toggle" onClick={() => set({ mode: m })}>
              <ModeIcon mode={m} size={15} /> {MODE_INFO[m].label}
            </button>
          ))}
        </div>
        <div className="grid-3">
          <ProvinceSelect label="From" allowAny="Anywhere" value={filters.origin ?? ''} onChange={(v) => set({ origin: v || undefined })} />
          <ProvinceSelect label="To" allowAny="Anywhere" value={filters.destination ?? ''} onChange={(v) => set({ destination: v || undefined })} />
          <Field label="Sort">
            {(id) => (
              <select id={id} value={filters.sort} onChange={(e) => set({ sort: e.target.value as MarketFilters['sort'] })}>
                <option value="closing">Closing soonest</option>
                <option value="newest">Newest first</option>
              </select>
            )}
          </Field>
        </div>
      </div>
      {q.isPending && <Spinner />}
      {q.error && <ErrorNote error={q.error} onRetry={() => void q.refetch()} />}
      {q.data?.length === 0 && (
        <Empty icon={<Search size={28} />} title="No open loads match">
          <p className="muted">Try another route or method. New loads appear here instantly.</p>
        </Empty>
      )}
      <div className="card-grid">
        {q.data?.map((s) => (
          <ShipmentCard key={s.id} shipment={s} role="carrier" />
        ))}
      </div>
    </div>
  )
}

function GroupedList({
  scope,
  title,
  lead,
  groups,
  empty
}: {
  scope: 'bids' | 'jobs'
  title: string
  lead: string
  groups: { title: string; phases: ShipmentPhase[] }[]
  empty: { icon: ReactNode; title: string; body: string }
}) {
  const q = useQuery({ queryKey: ['shipments', scope], queryFn: () => api.list(scope), refetchInterval: 60_000 })
  return (
    <div className="page">
      <h1 className="page-title">{title}</h1>
      <p className="muted lead">{lead}</p>
      {q.isPending && <Spinner />}
      {q.error && <ErrorNote error={q.error} onRetry={() => void q.refetch()} />}
      {q.data?.length === 0 && (
        <Empty icon={empty.icon} title={empty.title}>
          <p className="muted">{empty.body}</p>
          <a className="btn btn-primary" href="#/">
            Find loads
          </a>
        </Empty>
      )}
      {q.data &&
        groups.map((g) => {
          const items = q.data.filter((s) => g.phases.includes(s.phase))
          if (!items.length) return null
          return (
            <section key={g.title} className="group">
              <h2 className="group-title">
                {g.title} <span className="count">{items.length}</span>
              </h2>
              <div className="card-grid">
                {items.map((s) => (
                  <ShipmentCard key={s.id} shipment={s} role="carrier" />
                ))}
              </div>
            </section>
          )
        })}
    </div>
  )
}

export function CarrierBids() {
  return (
    <GroupedList
      scope="bids"
      title="My bids"
      lead="Auctions you are in. You can change or withdraw a bid until bidding closes; after that it is binding."
      groups={[
        { title: 'Bidding now', phases: ['bidding'] },
        { title: 'Waiting for the shipper', phases: ['awaiting_award'] },
        { title: 'Closed', phases: ['awarded', 'in_transit', 'delivered', 'cancelled', 'no_bids'] }
      ]}
      empty={{ icon: <Gavel size={28} />, title: 'No bids yet', body: 'Bid on an open load to see it here.' }}
    />
  )
}

export function CarrierJobs() {
  return (
    <GroupedList
      scope="jobs"
      title="Jobs"
      lead="Shipments you won. Mark pickup and delivery as you go — delivery time is checked against your guarantee."
      groups={[
        { title: 'To pick up', phases: ['awarded'] },
        { title: 'In transit', phases: ['in_transit'] },
        { title: 'Delivered', phases: ['delivered'] }
      ]}
      empty={{ icon: <Truck size={28} />, title: 'No jobs yet', body: 'Win an auction and the job lands here with the full addresses.' }}
    />
  )
}
