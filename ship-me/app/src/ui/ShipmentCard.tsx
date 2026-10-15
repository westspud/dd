import { CalendarClock, Package } from 'lucide-react'
import { CATEGORY_LABELS, formatIdr, formatInZone, formatKg, type Role, type Shipment } from '@shipme/shared'
import { Badge, Countdown, ModeIcon, PhaseBadge, RouteLine, stationTz } from './bits'

export function ShipmentCard({ shipment: s, role }: { shipment: Shipment; role: Role }) {
  const deliveryTz = stationTz(s.delivery)
  const guaranteed = s.winningBid?.deliverBy ?? s.deliverBy
  return (
    <a className="card shipment-card" href={`#/s/${s.id}`}>
      <div className="card-top">
        <span className={`mode-dot mode-${s.preferredMode}`} title={`Preferred: ${s.preferredMode}`}>
          <ModeIcon mode={s.preferredMode} size={18} />
        </span>
        <span className="ref">
          {s.ref} · {CATEGORY_LABELS[s.category]}
        </span>
        <PhaseBadge shipment={s} role={role} />
      </div>
      <h3 className="card-title">{s.title}</h3>
      <RouteLine shipment={s} />
      <div className="facts">
        <span>
          <Package size={15} aria-hidden /> {s.summary.pieces} pcs · {formatKg(s.summary.actualWeightKg)} · {s.summary.volumeM3} m³
        </span>
        <span>
          <CalendarClock size={15} aria-hidden /> {s.winningBid ? 'Guaranteed' : 'Deliver by'}{' '}
          {formatInZone(guaranteed, deliveryTz, { weekday: false })}
        </span>
      </div>
      <div className="card-bottom">
        <BidSummary s={s} role={role} />
        {s.phase === 'bidding' && <Countdown to={s.biddingClosesAt} />}
      </div>
    </a>
  )
}

function BidSummary({ s, role }: { s: Shipment; role: Role }) {
  if (s.winningBid && (s.phase === 'awarded' || s.phase === 'in_transit' || s.phase === 'delivered')) {
    return (
      <span>
        {role === 'shipper' ? `${s.winningBid.carrierName} · ` : 'Agreed '}
        <strong>{formatIdr(s.winningBid.amountIdr)}</strong>
      </span>
    )
  }
  if (role === 'carrier' && s.myBid && s.myBid.status !== 'withdrawn') {
    return (
      <span className="bid-line">
        Your bid <strong>{formatIdr(s.myBid.amountIdr)}</strong>{' '}
        {s.phase === 'bidding' &&
          (s.myBidLeading ? <Badge tone="ok">Leading</Badge> : <Badge tone="danger">Outbid · {formatIdr(s.lowestBidIdr ?? 0)}</Badge>)}
        {s.myBid.status === 'lost' && <Badge tone="muted">Not selected</Badge>}
      </span>
    )
  }
  if (s.lowestBidIdr === null) return <span className="muted">No bids yet</span>
  return (
    <span>
      Lowest <strong>{formatIdr(s.lowestBidIdr)}</strong> · {s.bidCount} {s.bidCount === 1 ? 'bid' : 'bids'}
    </span>
  )
}
