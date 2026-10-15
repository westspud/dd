import type { ReactNode } from 'react'
import { ArrowRight, LoaderCircle, Plane, Ship, Truck, TriangleAlert, type LucideProps } from 'lucide-react'
import {
  MODE_INFO,
  formatDuration,
  getProvince,
  isInterIsland,
  provinceTimeZone,
  type AddressView,
  type CarrierStats,
  type Role,
  type Shipment,
  type ShippingMode
} from '@shipme/shared'
import { useNow } from '../clock'

const MODE_ICONS = { air: Plane, sea: Ship, road: Truck } as const

export function ModeIcon({ mode, ...props }: { mode: ShippingMode } & LucideProps) {
  const Icon = MODE_ICONS[mode]
  return <Icon aria-hidden {...props} />
}

export function ModeChip({ mode, suffix }: { mode: ShippingMode; suffix?: string }) {
  return (
    <span className={`chip chip-${mode}`}>
      <ModeIcon mode={mode} size={14} />
      {MODE_INFO[mode].label}
      {suffix}
    </span>
  )
}

type Tone = 'brand' | 'warn' | 'ok' | 'muted' | 'violet' | 'teal' | 'danger'

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}

/** Status wording depends on who is looking: the same "open, bidding closed" is a to-do for the shipper. */
export function phaseBadge(s: Shipment, role: Role): { label: string; tone: Tone } {
  switch (s.phase) {
    case 'bidding':
      return { label: 'Bidding open', tone: 'brand' }
    case 'awaiting_award':
      return role === 'shipper' ? { label: 'Choose a carrier', tone: 'warn' } : { label: 'Bidding closed', tone: 'muted' }
    case 'no_bids':
      return { label: 'No bids', tone: 'muted' }
    case 'awarded':
      if (role === 'shipper') return { label: 'Awaiting pickup', tone: 'violet' }
      return s.winningBid ? { label: 'Ready for pickup', tone: 'violet' } : { label: 'Awarded', tone: 'muted' }
    case 'in_transit':
      return { label: 'In transit', tone: 'teal' }
    case 'delivered':
      return s.deliveredOnTime === false ? { label: 'Delivered late', tone: 'warn' } : { label: 'Delivered', tone: 'ok' }
    case 'cancelled':
      return { label: 'Cancelled', tone: 'muted' }
  }
}

export function PhaseBadge({ shipment, role }: { shipment: Shipment; role: Role }) {
  const { label, tone } = phaseBadge(shipment, role)
  return <Badge tone={tone}>{label}</Badge>
}

/** Live countdown; under an hour it turns urgent. */
export function Countdown({ to, prefix = 'Closes in' }: { to: string; prefix?: string }) {
  const now = useNow()
  const left = new Date(to).getTime() - now
  if (left <= 0) return <span className="countdown countdown-done">Bidding closed</span>
  return (
    <span className={`countdown${left < 3_600_000 ? ' countdown-urgent' : ''}`}>
      {prefix} <strong>{formatDuration(left)}</strong>
    </span>
  )
}

export function place(a: AddressView): string {
  return `${a.city}, ${getProvince(a.provinceId).name}`
}

export function RouteLine({ shipment, large = false }: { shipment: Shipment; large?: boolean }) {
  const inter = isInterIsland(shipment.pickup.provinceId, shipment.delivery.provinceId)
  return (
    <div className={`route${large ? ' route-large' : ''}`}>
      <span className="route-end">
        <strong>{shipment.pickup.city}</strong>
        <small>
          {getProvince(shipment.pickup.provinceId).name} · {provinceTimeZone(shipment.pickup.provinceId)}
        </small>
      </span>
      <span className="route-arrow" aria-label="to">
        <ArrowRight size={large ? 22 : 16} aria-hidden />
        {inter && <small>inter-island</small>}
      </span>
      <span className="route-end">
        <strong>{shipment.delivery.city}</strong>
        <small>
          {getProvince(shipment.delivery.provinceId).name} · {provinceTimeZone(shipment.delivery.provinceId)}
        </small>
      </span>
    </div>
  )
}

export function stationTz(a: AddressView) {
  return provinceTimeZone(a.provinceId)
}

export function CarrierRecord({ stats }: { stats: CarrierStats }) {
  if (stats.onTimeRate === null) return <span className="muted">New carrier</span>
  const pct = Math.round(stats.onTimeRate * 100)
  return (
    <span className={pct >= 90 ? 'record-good' : pct >= 70 ? 'record-ok' : 'record-poor'}>
      {pct}% on time · {stats.completedJobs} {stats.completedJobs === 1 ? 'job' : 'jobs'}
    </span>
  )
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="spinner" role="status">
      <LoaderCircle className="spin" size={22} aria-hidden />
      <span>{label}…</span>
    </div>
  )
}

export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : 'Something went wrong'
  return (
    <div className="note note-error" role="alert">
      <TriangleAlert size={18} aria-hidden />
      <span>{message}</span>
      {onRetry && (
        <button className="btn btn-small btn-ghost" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  )
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {children}
    </div>
  )
}

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="logo-mark">
      <rect width="64" height="64" rx="14" fill="var(--brand)" />
      <path d="M14 24 32 14l18 10v18L32 52 14 42z" fill="#fff" opacity=".95" />
      <path d="M14 24l18 10 18-10M32 34v18" fill="none" stroke="var(--brand)" strokeWidth="3" strokeLinejoin="round" />
      <path d="M41 19 23 29" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round" />
    </svg>
  )
}
