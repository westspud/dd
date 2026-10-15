import { useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  CalendarClock,
  CircleCheck,
  Clock,
  Gavel,
  Lock,
  MapPin,
  Package,
  PackageCheck,
  Phone,
  Timer,
  Trophy,
  Truck,
  TriangleAlert,
  Wallet
} from 'lucide-react'
import {
  CATEGORY_LABELS,
  MODE_INFO,
  SHIPPING_MODES,
  checkBid,
  fieldErrorsFromZod,
  formatDuration,
  formatIdr,
  formatInZone,
  formatKg,
  formatPhone,
  getProvince,
  placeBidSchema,
  type AddressView,
  type Shipment,
  type ShippingMode,
  type User
} from '@shipme/shared'
import { api, ApiError } from '../api'
import { useLivePhase, useNow } from '../clock'
import { goBack } from '../router'
import { useToast } from '../toast'
import {
  Badge,
  CarrierRecord,
  Countdown,
  Empty,
  ErrorNote,
  ModeChip,
  ModeIcon,
  PhaseBadge,
  RouteLine,
  Spinner,
  stationTz
} from '../ui/bits'
import { Field, MoneyField, ZonedDateTimeField } from '../ui/fields'

export function ShipmentDetail({ id, user }: { id: string; user: User }) {
  const q = useQuery({ queryKey: ['shipment', id], queryFn: () => api.get(id) })
  if (q.isPending) return <Spinner />
  if (q.error) {
    if (q.error instanceof ApiError && q.error.status === 404) {
      return (
        <Empty icon={<Package size={28} />} title="Shipment not available">
          <p className="muted">It may have been awarded to another carrier or cancelled.</p>
          <a className="btn btn-primary" href="#/">
            Back
          </a>
        </Empty>
      )
    }
    return <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
  }
  return <Detail shipment={q.data} user={user} />
}

/** Applies a mutation result to the cache so the screen updates before the live refetch arrives. */
function useShipmentAction<A>(fn: (arg: A) => Promise<Shipment>, success?: (s: Shipment) => string) {
  const queryClient = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: fn,
    onSuccess: (s) => {
      queryClient.setQueryData(['shipment', s.id], s)
      void queryClient.invalidateQueries({ queryKey: ['shipments'] })
      void queryClient.invalidateQueries({ queryKey: ['me'] })
      if (success) toast({ tone: 'success', title: success(s) })
    }
  })
}

function Detail({ shipment, user }: { shipment: Shipment; user: User }) {
  const s = useLivePhase(shipment)
  const deliveryTz = stationTz(s.delivery)
  const pickupTz = stationTz(s.pickup)

  return (
    <div className="page detail">
      <button className="back" onClick={() => goBack('/')}>
        <ArrowLeft size={18} aria-hidden /> Back
      </button>

      <header className="card detail-head">
        <div className="card-top">
          <span className="ref">
            {s.ref} · {CATEGORY_LABELS[s.category]} · posted by {s.shipperName}
          </span>
          <PhaseBadge shipment={s} role={user.role} />
        </div>
        <h1 className="detail-title">{s.title}</h1>
        <RouteLine shipment={s} large />
        <div className="key-facts">
          <Fact icon={<ModeIcon mode={s.preferredMode} size={18} />} label="Preferred method">
            {MODE_INFO[s.preferredMode].label}
            {s.acceptOtherModes && <small> · other methods welcome</small>}
          </Fact>
          <Fact icon={<CalendarClock size={18} />} label="Must arrive by">
            {formatInZone(s.deliverBy, deliveryTz)}
          </Fact>
          <Fact icon={<Clock size={18} />} label="Ready for pickup">
            {formatInZone(s.pickupReadyAt, pickupTz)}
          </Fact>
          <Fact icon={<Wallet size={18} />} label="Budget">
            {s.maxBudgetIdr ? `up to ${formatIdr(s.maxBudgetIdr)}` : 'Open'}
          </Fact>
        </div>
        {s.phase === 'bidding' && (
          <div className="bidding-strip">
            <Countdown to={s.biddingClosesAt} prefix="Bidding closes in" />
            <span>
              {s.bidCount} {s.bidCount === 1 ? 'bid' : 'bids'}
              {s.lowestBidIdr !== null && (
                <>
                  {' '}
                  · lowest <strong>{formatIdr(s.lowestBidIdr)}</strong>
                </>
              )}
            </span>
            {s.extensions > 0 && <Badge tone="warn">Extended ×{s.extensions}</Badge>}
          </div>
        )}
      </header>

      {user.role === 'shipper' ? <ShipperPanel s={s} /> : <CarrierPanel s={s} user={user} />}

      <Cargo s={s} />
      <Addresses s={s} />
      <Timeline s={s} />
    </div>
  )
}

function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="fact">
      <span className="fact-icon" aria-hidden>
        {icon}
      </span>
      <span>
        <small>{label}</small>
        <strong>{children}</strong>
      </span>
    </div>
  )
}

// ── Shipper ──────────────────────────────────────────────────────────────────

function ShipperPanel({ s }: { s: Shipment }) {
  if (s.winningBid) return <Agreement s={s} viewer="shipper" />
  if (s.phase === 'cancelled') {
    return (
      <section className="card">
        <p className="muted">This shipment was cancelled. Carriers who bid have been notified.</p>
      </section>
    )
  }
  return (
    <>
      <BidBoard s={s} />
      <CancelShipment s={s} />
    </>
  )
}

function BidBoard({ s }: { s: Shipment }) {
  const [confirming, setConfirming] = useState<string | null>(null)
  const award = useShipmentAction((bidId: string) => api.award(s.id, bidId), (r) => `${r.ref} awarded to ${r.winningBid?.carrierName}`)
  const bids = (s.bids ?? []).filter((b) => b.status === 'active')
  const pickupTz = stationTz(s.pickup)
  const deliveryTz = stationTz(s.delivery)
  const fastest = bids.length ? Math.min(...bids.map((b) => new Date(b.deliverBy).getTime())) : 0

  return (
    <section className="card">
      <h2 className="section-title">
        <Gavel size={18} aria-hidden /> Bids
        {bids.length > 0 && <span className="count">{bids.length}</span>}
      </h2>
      {bids.length === 0 ? (
        <p className="muted">
          {s.phase === 'bidding'
            ? 'No bids yet. Carriers are notified live — bids will appear here the moment they arrive.'
            : 'Bidding closed without any bids. Cancel this shipment and post it again with a later deadline or a different method.'}
        </p>
      ) : (
        <>
          <p className="muted small">
            {s.phase === 'bidding'
              ? 'You can accept a bid now, or wait until bidding closes. You don’t have to pick the cheapest.'
              : 'Bidding has closed. Choose the carrier you want.'}
          </p>
          <ol className="bids">
            {bids.map((b, i) => {
              const margin = new Date(s.deliverBy).getTime() - new Date(b.deliverBy).getTime()
              return (
                <li key={b.id} className="bid">
                  <div className="bid-main">
                    <div>
                      <strong className="bid-carrier">{b.carrierName}</strong>
                      <small>
                        <CarrierRecord stats={b.carrierStats} />
                      </small>
                    </div>
                    <div className="bid-amount">
                      {formatIdr(b.amountIdr)}
                      <span className="bid-tags">
                        {i === 0 && <Badge tone="ok">Lowest</Badge>}
                        {new Date(b.deliverBy).getTime() === fastest && bids.length > 1 && <Badge tone="brand">Fastest</Badge>}
                      </span>
                    </div>
                  </div>
                  <div className="bid-terms">
                    <ModeChip mode={b.mode} />
                    <span>
                      <Truck size={14} aria-hidden /> Pickup {formatInZone(b.pickupAt, pickupTz, { weekday: false })}
                    </span>
                    <span>
                      <PackageCheck size={14} aria-hidden /> Guarantees {formatInZone(b.deliverBy, deliveryTz, { weekday: false })}
                      {margin > 0 && <small className="muted"> · {formatDuration(margin)} before your deadline</small>}
                    </span>
                  </div>
                  {b.note && <p className="bid-note">“{b.note}”</p>}
                  <div className="bid-actions">
                    {confirming === b.id ? (
                      <>
                        <span className="small">
                          Award to {b.carrierName} for {formatIdr(b.amountIdr)}? Other bids will be declined.
                        </span>
                        <button className="btn btn-ghost btn-small" onClick={() => setConfirming(null)}>
                          Back
                        </button>
                        <button className="btn btn-accent btn-small" disabled={award.isPending} onClick={() => award.mutate(b.id)}>
                          {award.isPending ? 'Awarding…' : 'Confirm award'}
                        </button>
                      </>
                    ) : (
                      <button className="btn btn-primary btn-small" onClick={() => setConfirming(b.id)}>
                        <Trophy size={16} aria-hidden /> Accept bid
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        </>
      )}
      {award.error && <ErrorNote error={award.error} />}
    </section>
  )
}

function CancelShipment({ s }: { s: Shipment }) {
  const [confirm, setConfirm] = useState(false)
  const cancel = useShipmentAction(() => api.cancel(s.id), (r) => `${r.ref} cancelled`)
  return (
    <div className="danger-zone">
      {confirm ? (
        <>
          <span className="small">Cancel this shipment? Carriers who bid will be told.</span>
          <button className="btn btn-ghost btn-small" onClick={() => setConfirm(false)}>
            Keep it
          </button>
          <button className="btn btn-danger btn-small" disabled={cancel.isPending} onClick={() => cancel.mutate(undefined)}>
            Cancel shipment
          </button>
        </>
      ) : (
        <button className="btn btn-ghost btn-small" onClick={() => setConfirm(true)}>
          Cancel shipment
        </button>
      )}
      {cancel.error && <ErrorNote error={cancel.error} />}
    </div>
  )
}

// ── Agreement (after award) ──────────────────────────────────────────────────

function Agreement({ s, viewer, actions }: { s: Shipment; viewer: 'shipper' | 'carrier'; actions?: ReactNode }) {
  const b = s.winningBid!
  const deliveryTz = stationTz(s.delivery)
  const pickupTz = stationTz(s.pickup)
  return (
    <section className="card agreement">
      <h2 className="section-title">
        <Trophy size={18} aria-hidden /> {viewer === 'shipper' ? 'Your carrier' : 'You won this job'}
      </h2>
      {s.phase === 'delivered' && <DeliveryVerdict s={s} />}
      {s.phase === 'in_transit' && <GuaranteeClock deadline={b.deliverBy} />}
      <dl className="kv">
        {viewer === 'shipper' && (
          <>
            <dt>Carrier</dt>
            <dd>
              {b.carrierName}
              <br />
              <small>
                <CarrierRecord stats={b.carrierStats} />
              </small>
            </dd>
          </>
        )}
        <dt>Agreed price</dt>
        <dd>
          <strong>{formatIdr(b.amountIdr)}</strong>
        </dd>
        <dt>Method</dt>
        <dd>
          <ModeChip mode={b.mode} />
        </dd>
        <dt>{s.pickedUpAt ? 'Picked up' : 'Planned pickup'}</dt>
        <dd>{formatInZone(s.pickedUpAt ?? b.pickupAt, pickupTz)}</dd>
        <dt>Guaranteed delivery</dt>
        <dd>
          <strong>{formatInZone(b.deliverBy, deliveryTz)}</strong>
        </dd>
        {s.deliveredAt && (
          <>
            <dt>Delivered</dt>
            <dd>{formatInZone(s.deliveredAt, deliveryTz)}</dd>
          </>
        )}
        {b.note && (
          <>
            <dt>Carrier note</dt>
            <dd>{b.note}</dd>
          </>
        )}
      </dl>
      {actions}
    </section>
  )
}

function GuaranteeClock({ deadline }: { deadline: string }) {
  const now = useNow()
  const left = new Date(deadline).getTime() - now
  return left >= 0 ? (
    <p className="note note-info">
      <Timer size={18} aria-hidden /> Due in <strong>{formatDuration(left)}</strong> to meet the guaranteed time.
    </p>
  ) : (
    <p className="note note-warn">
      <TriangleAlert size={18} aria-hidden /> Overdue by <strong>{formatDuration(-left)}</strong>.
    </p>
  )
}

function DeliveryVerdict({ s }: { s: Shipment }) {
  if (!s.deliveredAt || !s.winningBid) return null
  const late = new Date(s.deliveredAt).getTime() - new Date(s.winningBid.deliverBy).getTime()
  return late <= 0 ? (
    <p className="note note-ok">
      <CircleCheck size={18} aria-hidden /> Delivered on time — {formatDuration(-late)} before the guaranteed time.
    </p>
  ) : (
    <p className="note note-warn">
      <TriangleAlert size={18} aria-hidden /> Delivered {formatDuration(late)} after the guaranteed time.
    </p>
  )
}

// ── Carrier ──────────────────────────────────────────────────────────────────

function CarrierPanel({ s, user }: { s: Shipment; user: User }) {
  const won = s.winningBid?.carrierId === user.id
  if (won) return <Agreement s={s} viewer="carrier" actions={<JobActions s={s} />} />
  if (s.phase === 'bidding') return <BidPanel s={s} />
  const mine = s.myBid && s.myBid.status !== 'withdrawn' ? s.myBid : null
  const message =
    s.phase === 'cancelled'
      ? 'The shipper cancelled this shipment.'
      : s.phase === 'awaiting_award'
        ? mine
          ? `Bidding has closed. Your bid of ${formatIdr(mine.amountIdr)} is with the shipper, who will pick a carrier.`
          : 'Bidding has closed.'
        : s.status !== 'open'
          ? 'This shipment was awarded to another carrier.'
          : 'Bidding has closed.'
  return (
    <section className="card">
      <p className="muted">{message}</p>
    </section>
  )
}

function JobActions({ s }: { s: Shipment }) {
  const [confirm, setConfirm] = useState(false)
  const pickup = useShipmentAction(() => api.pickup(s.id), (r) => `${r.ref} marked as picked up`)
  const deliver = useShipmentAction(() => api.deliver(s.id), (r) => `${r.ref} delivered`)
  const action = s.phase === 'awarded' ? pickup : s.phase === 'in_transit' ? deliver : null
  if (!action) return null
  const verb = s.phase === 'awarded' ? 'picked up' : 'delivered'
  return (
    <div className="job-actions">
      {confirm ? (
        <>
          <span className="small">
            {s.phase === 'awarded'
              ? 'Confirm you have collected the goods from the pickup address.'
              : 'Confirm the goods were handed over at the delivery address. The time is recorded now.'}
          </span>
          <button className="btn btn-ghost btn-small" onClick={() => setConfirm(false)}>
            Back
          </button>
          <button
            className="btn btn-accent btn-small"
            disabled={action.isPending}
            onClick={() => action.mutate(undefined, { onSuccess: () => setConfirm(false) })}
          >
            Yes, {verb}
          </button>
        </>
      ) : (
        <button className="btn btn-primary btn-block" onClick={() => setConfirm(true)}>
          {s.phase === 'awarded' ? <Truck size={18} aria-hidden /> : <PackageCheck size={18} aria-hidden />} Mark as {verb}
        </button>
      )}
      {action.error && <ErrorNote error={action.error} />}
    </div>
  )
}

function roundUpToHour(ms: number): string {
  const d = new Date(ms)
  d.setUTCMinutes(0, 0, 0)
  d.setUTCHours(d.getUTCHours() + 1)
  return d.toISOString()
}

function BidPanel({ s }: { s: Shipment }) {
  const active = s.myBid?.status === 'active' ? s.myBid : null
  const [amount, setAmount] = useState<number | null>(active?.amountIdr ?? null)
  const [mode, setMode] = useState<ShippingMode>(active?.mode ?? s.preferredMode)
  const [pickupAt, setPickupAt] = useState(
    active?.pickupAt ?? roundUpToHour(Math.max(new Date(s.pickupReadyAt).getTime() - 1, Date.now()))
  )
  const [deliverBy, setDeliverBy] = useState(active?.deliverBy ?? s.deliverBy)
  const [note, setNote] = useState(active?.note ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [editing, setEditing] = useState(!active)

  const place = useShipmentAction(
    (input: { amountIdr: number; mode: ShippingMode; pickupAt: string; deliverBy: string; note: string }) => api.bid(s.id, input),
    (r) => `Bid ${active ? 'updated' : 'placed'} on ${r.ref}`
  )
  const withdraw = useShipmentAction(() => api.withdraw(s.id), (r) => `Bid withdrawn from ${r.ref}`)

  const pickupTz = stationTz(s.pickup)
  const deliveryTz = stationTz(s.delivery)
  const modes = s.acceptOtherModes ? SHIPPING_MODES : [s.preferredMode]
  const chargeable = s.summary.chargeableWeightKg[mode]

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const input = { amountIdr: amount ?? Number.NaN, mode, pickupAt, deliverBy, note }
    const parsed = placeBidSchema.safeParse(input)
    const found = parsed.success ? checkBid(s, parsed.data, new Date()) : fieldErrorsFromZod(parsed.error)
    setErrors(found)
    if (Object.keys(found).length) return
    place.mutate(input, {
      onSuccess: () => setEditing(false),
      onError: (err) => err instanceof ApiError && setErrors(err.fields)
    })
  }

  if (active && !editing) {
    return (
      <section className="card my-bid">
        <h2 className="section-title">
          <Gavel size={18} aria-hidden /> Your bid
          {s.myBidLeading ? <Badge tone="ok">Leading</Badge> : <Badge tone="danger">Outbid</Badge>}
        </h2>
        {!s.myBidLeading && s.lowestBidIdr !== null && (
          <p className="note note-warn">
            <TriangleAlert size={18} aria-hidden /> Lowest bid is now {formatIdr(s.lowestBidIdr)}. Lower your price or offer a faster
            guaranteed time.
          </p>
        )}
        <dl className="kv">
          <dt>Price</dt>
          <dd>
            <strong>{formatIdr(active.amountIdr)}</strong>
          </dd>
          <dt>Method</dt>
          <dd>
            <ModeChip mode={active.mode} />
          </dd>
          <dt>Pickup</dt>
          <dd>{formatInZone(active.pickupAt, pickupTz)}</dd>
          <dt>Guaranteed delivery</dt>
          <dd>{formatInZone(active.deliverBy, deliveryTz)}</dd>
        </dl>
        <div className="row-actions">
          <button className="btn btn-primary" onClick={() => setEditing(true)}>
            Change bid
          </button>
          <button className="btn btn-ghost" disabled={withdraw.isPending} onClick={() => withdraw.mutate(undefined)}>
            Withdraw
          </button>
        </div>
        {withdraw.error && <ErrorNote error={withdraw.error} />}
      </section>
    )
  }

  return (
    <form className="card bid-form" onSubmit={submit} noValidate>
      <h2 className="section-title">
        <Gavel size={18} aria-hidden /> {active ? 'Change your bid' : 'Place a bid'}
      </h2>
      <p className="muted small">
        {s.lowestBidIdr !== null ? (
          <>
            Lowest bid so far: <strong>{formatIdr(s.lowestBidIdr)}</strong>.{' '}
          </>
        ) : (
          'No bids yet — set the pace. '
        )}
        Your price covers pickup to door delivery. The delivery time you enter is your guarantee.
      </p>
      <MoneyField
        label="Your price"
        value={amount}
        onChange={setAmount}
        error={errors.amountIdr}
        hint={
          amount && chargeable
            ? `≈ ${formatIdr(Math.round(amount / chargeable))} per chargeable kg (${formatKg(chargeable)} by ${MODE_INFO[mode].label.toLowerCase()})`
            : s.maxBudgetIdr
              ? `Shipper's budget: up to ${formatIdr(s.maxBudgetIdr)}`
              : undefined
        }
      />
      <Field label="Method" error={errors.mode}>
        {() => (
          <div className="chips" role="radiogroup" aria-label="Method">
            {modes.map((m) => (
              <button type="button" key={m} role="radio" aria-checked={mode === m} className="chip-toggle" onClick={() => setMode(m)}>
                <ModeIcon mode={m} size={15} /> {MODE_INFO[m].label}
              </button>
            ))}
          </div>
        )}
      </Field>
      <div className="grid-2">
        <ZonedDateTimeField label="Pickup at" tz={pickupTz} valueIso={pickupAt} onChange={setPickupAt} error={errors.pickupAt} minIso={s.pickupReadyAt} />
        <ZonedDateTimeField
          label="Guaranteed delivery by"
          tz={deliveryTz}
          valueIso={deliverBy}
          onChange={setDeliverBy}
          error={errors.deliverBy}
          hint={`Shipper needs it by ${formatInZone(s.deliverBy, deliveryTz)}`}
        />
      </div>
      <Field label="Note to shipper (optional)">
        {(id) => (
          <textarea
            id={id}
            rows={2}
            maxLength={500}
            placeholder="Route, vehicle or vessel, insurance, handling…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        )}
      </Field>
      {place.error && !(place.error instanceof ApiError && Object.keys(place.error.fields).length) && <ErrorNote error={place.error} />}
      <div className="row-actions">
        {active && (
          <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>
            Keep current bid
          </button>
        )}
        <button className="btn btn-accent" disabled={place.isPending}>
          {place.isPending ? 'Sending…' : active ? 'Update bid' : 'Place bid'}
        </button>
      </div>
    </form>
  )
}

// ── Cargo, addresses, timeline ───────────────────────────────────────────────

function Cargo({ s }: { s: Shipment }) {
  return (
    <section className="card">
      <h2 className="section-title">
        <Package size={18} aria-hidden /> Cargo
      </h2>
      {s.description && <p>{s.description}</p>}
      <table className="table">
        <thead>
          <tr>
            <th>Qty</th>
            <th>Size (L×W×H)</th>
            <th>Weight each</th>
          </tr>
        </thead>
        <tbody>
          {s.packages.map((p, i) => (
            <tr key={i}>
              <td>{p.quantity}×</td>
              <td>
                {p.lengthCm}×{p.widthCm}×{p.heightCm} cm
              </td>
              <td>{formatKg(p.weightKg)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="totals">
        <div>
          <span>Pieces</span>
          <strong>{s.summary.pieces}</strong>
        </div>
        <div>
          <span>Actual weight</span>
          <strong>{formatKg(s.summary.actualWeightKg)}</strong>
        </div>
        <div>
          <span>Volume</span>
          <strong>{s.summary.volumeM3} m³</strong>
        </div>
        <div>
          <span>Longest side</span>
          <strong>{s.summary.longestSideCm} cm</strong>
        </div>
      </div>
      <h3 className="subsection-title">Chargeable weight</h3>
      <div className="chargeable">
        {SHIPPING_MODES.map((m) => (
          <div key={m} className={`chargeable-item${m === s.preferredMode ? ' preferred' : ''}`}>
            <ModeIcon mode={m} size={18} />
            <span>{MODE_INFO[m].label}</span>
            <strong>{formatKg(s.summary.chargeableWeightKg[m])}</strong>
          </div>
        ))}
      </div>
      {s.declaredValueIdr !== null && <p className="muted small">Declared value: {formatIdr(s.declaredValueIdr)}</p>}
    </section>
  )
}

function Addresses({ s }: { s: Shipment }) {
  return (
    <section className="card">
      <h2 className="section-title">
        <MapPin size={18} aria-hidden /> Addresses
      </h2>
      <div className="grid-2">
        <AddressCard title="Pickup" a={s.pickup} />
        <AddressCard title="Delivery" a={s.delivery} />
      </div>
      {s.addressesRedacted && (
        <p className="note note-info">
          <Lock size={18} aria-hidden /> Street address and contact details are shared with the carrier who wins the job.
        </p>
      )}
    </section>
  )
}

function AddressCard({ title, a }: { title: string; a: AddressView }) {
  const province = getProvince(a.provinceId)
  return (
    <div className="address">
      <h3>{title}</h3>
      {a.contactName && <strong>{a.contactName}</strong>}
      {a.street && <span>{a.street}</span>}
      <span>
        {a.district}, {a.city}
      </span>
      <span>
        {province.name} {a.postalCode}
      </span>
      <small className="muted">
        {province.island} · {province.tz}
      </small>
      {a.phone && (
        <a className="phone-link" href={`tel:${a.phone}`}>
          <Phone size={14} aria-hidden /> {formatPhone(a.phone)}
        </a>
      )}
      {a.notes && <small className="address-notes">{a.notes}</small>}
    </div>
  )
}

function Timeline({ s }: { s: Shipment }) {
  const tzFor = (kind: string) => (kind === 'delivered' ? stationTz(s.delivery) : stationTz(s.pickup))
  return (
    <section className="card">
      <h2 className="section-title">
        <Clock size={18} aria-hidden /> Timeline
      </h2>
      <ol className="timeline">
        {s.timeline.map((e, i) => (
          <li key={i} className={`tl-${e.kind}`}>
            <span className="tl-dot" aria-hidden />
            <span>
              <strong>{e.text}</strong>
              <small>{formatInZone(e.at, tzFor(e.kind))}</small>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
