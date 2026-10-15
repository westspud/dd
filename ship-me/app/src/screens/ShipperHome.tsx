import { useQuery } from '@tanstack/react-query'
import { Boxes, Plus } from 'lucide-react'
import type { Shipment, ShipmentPhase } from '@shipme/shared'
import { api } from '../api'
import { Empty, ErrorNote, Spinner } from '../ui/bits'
import { ShipmentCard } from '../ui/ShipmentCard'

const GROUPS: { title: string; phases: ShipmentPhase[]; hint?: string }[] = [
  { title: 'Choose a carrier', phases: ['awaiting_award'], hint: 'Bidding has closed — pick the bid you want.' },
  { title: 'Bidding now', phases: ['bidding'] },
  { title: 'On the way', phases: ['awarded', 'in_transit'] },
  { title: 'History', phases: ['delivered', 'no_bids', 'cancelled'] }
]

export function ShipperHome() {
  const q = useQuery({ queryKey: ['shipments', 'mine'], queryFn: () => api.list('mine'), refetchInterval: 60_000 })

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Your shipments</h1>
          {q.data && <Stats shipments={q.data} />}
        </div>
        <a className="btn btn-accent" href="#/new">
          <Plus size={18} aria-hidden /> New shipment
        </a>
      </div>
      {q.isPending && <Spinner />}
      {q.error && <ErrorNote error={q.error} onRetry={() => void q.refetch()} />}
      {q.data?.length === 0 && (
        <Empty icon={<Boxes size={28} />} title="No shipments yet">
          <p className="muted">Post your first load — carriers across Indonesia will bid to move it.</p>
          <a className="btn btn-primary" href="#/new">
            Post a shipment
          </a>
        </Empty>
      )}
      {q.data &&
        GROUPS.map((g) => {
          const items = q.data.filter((s) => g.phases.includes(s.phase))
          if (!items.length) return null
          return (
            <section key={g.title} className="group">
              <h2 className="group-title">
                {g.title} <span className="count">{items.length}</span>
              </h2>
              {g.hint && <p className="muted small">{g.hint}</p>}
              <div className="card-grid">
                {items.map((s) => (
                  <ShipmentCard key={s.id} shipment={s} role="shipper" />
                ))}
              </div>
            </section>
          )
        })}
    </div>
  )
}

function Stats({ shipments }: { shipments: Shipment[] }) {
  const count = (...phases: ShipmentPhase[]) => shipments.filter((s) => phases.includes(s.phase)).length
  const bids = shipments.filter((s) => s.phase === 'bidding').reduce((n, s) => n + s.bidCount, 0)
  return (
    <p className="muted">
      {count('bidding')} bidding · {bids} bids received · {count('awarded', 'in_transit')} on the way
    </p>
  )
}
