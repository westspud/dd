import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Gavel, MapPin, Package, Plus, Trash2, Info } from 'lucide-react'
import {
  CARGO_CATEGORIES,
  CATEGORY_LABELS,
  MODE_INFO,
  SHIPPING_MODES,
  checkShipmentTiming,
  createShipmentSchema,
  fieldErrorsFromZod,
  formatIdr,
  formatInZone,
  formatKg,
  provinceTimeZone,
  routeAdvice,
  summarizePackages,
  utcIsoToWallTime,
  wallTimeToUtcIso,
  type CargoCategory,
  type CreateShipmentInput,
  type PackageLine,
  type ShippingMode,
  type TimeZoneCode
} from '@shipme/shared'
import { api, ApiError } from '../api'
import { navigate } from '../router'
import { useToast } from '../toast'
import { AddressFields, emptyAddress, type AddressDraft } from '../ui/AddressFields'
import { ErrorNote, ModeIcon } from '../ui/bits'
import { Field, MoneyField, NumberInput, TextField, ZonedDateTimeField } from '../ui/fields'

const CLOSE_PRESETS = [
  { id: '1h', label: '1 hour', hours: 1 },
  { id: '6h', label: '6 hours', hours: 6 },
  { id: '24h', label: '1 day', hours: 24 },
  { id: '72h', label: '3 days', hours: 72 },
  { id: 'custom', label: 'Pick a time', hours: 0 }
] as const
type ClosePreset = (typeof CLOSE_PRESETS)[number]['id']

const tzOf = (a: AddressDraft): TimeZoneCode => (a.provinceId ? provinceTimeZone(a.provinceId) : 'WIB')

/** `days` from today at a local wall-clock time in `tz`, as UTC ISO. */
function localDayAt(days: number, hhmm: string, tz: TimeZoneCode): string {
  const today = utcIsoToWallTime(new Date().toISOString(), tz).slice(0, 10)
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return wallTimeToUtcIso(`${d.toISOString().slice(0, 10)}T${hhmm}`, tz)
}

/** Keep the wall-clock time the user picked when the place (and so the time zone) changes. */
const rezone = (iso: string, from: TimeZoneCode, to: TimeZoneCode): string =>
  from === to ? iso : wallTimeToUtcIso(utcIsoToWallTime(iso, from), to)

const newLine = (): PackageLine => ({ quantity: 1, lengthCm: Number.NaN, widthCm: Number.NaN, heightCm: Number.NaN, weightKg: Number.NaN })

export function NewShipment() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<CargoCategory>('general')
  const [description, setDescription] = useState('')
  const [declaredValue, setDeclaredValue] = useState<number | null>(null)
  const [packages, setPackages] = useState<PackageLine[]>([newLine()])
  const [pickup, setPickup] = useState<AddressDraft>(emptyAddress)
  const [delivery, setDelivery] = useState<AddressDraft>(emptyAddress)
  const [pickupReadyAt, setPickupReadyAt] = useState(() => localDayAt(1, '09:00', 'WIB'))
  const [deliverBy, setDeliverBy] = useState(() => localDayAt(5, '17:00', 'WIB'))
  const [mode, setMode] = useState<ShippingMode>('road')
  const [acceptOtherModes, setAcceptOtherModes] = useState(false)
  const [closePreset, setClosePreset] = useState<ClosePreset>('24h')
  const [customClose, setCustomClose] = useState(() => new Date(Date.now() + 24 * 3_600_000).toISOString())
  const [budget, setBudget] = useState<number | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const pickupTz = tzOf(pickup)
  const deliveryTz = tzOf(delivery)

  const validLines = packages.filter((p) => [p.quantity, p.lengthCm, p.widthCm, p.heightCm, p.weightKg].every((n) => n > 0))
  const summary = summarizePackages(validLines)
  const advice = pickup.provinceId && delivery.provinceId ? routeAdvice(pickup.provinceId, delivery.provinceId, mode) : null

  const closesAt = (): string => {
    const preset = CLOSE_PRESETS.find((p) => p.id === closePreset)!
    return closePreset === 'custom' ? customClose : new Date(Date.now() + preset.hours * 3_600_000).toISOString()
  }

  const create = useMutation({
    mutationFn: api.create,
    onSuccess: (s) => {
      void queryClient.invalidateQueries({ queryKey: ['shipments'] })
      queryClient.setQueryData(['shipment', s.id], s)
      toast({ tone: 'success', title: `${s.ref} is live`, body: 'Carriers can bid now. We will notify you as bids arrive.' })
      navigate(`/s/${s.id}`, { replace: true })
    },
    onError: (err) => {
      if (err instanceof ApiError && Object.keys(err.fields).length) showErrors(err.fields)
    }
  })

  const showErrors = (found: Record<string, string>) => {
    setErrors(found)
    requestAnimationFrame(() => document.querySelector('.field-invalid, .num.field-invalid')?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const input: CreateShipmentInput = {
      title,
      category,
      description,
      declaredValueIdr: declaredValue,
      packages,
      pickup: pickup as CreateShipmentInput['pickup'],
      delivery: delivery as CreateShipmentInput['delivery'],
      pickupReadyAt,
      deliverBy,
      preferredMode: mode,
      acceptOtherModes,
      biddingClosesAt: closesAt(),
      maxBudgetIdr: budget
    }
    const parsed = createShipmentSchema.safeParse(input)
    const found = parsed.success ? checkShipmentTiming(parsed.data, new Date()) : fieldErrorsFromZod(parsed.error)
    if (Object.keys(found).length) return showErrors(found)
    setErrors({})
    create.mutate(input)
  }

  const updateLine = (i: number, patch: Partial<PackageLine>) =>
    setPackages((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))

  return (
    <form className="page form-page" onSubmit={submit} noValidate>
      <h1 className="page-title">New shipment</h1>
      <p className="muted lead">Describe the load once. Carriers compete on price and on the delivery time they guarantee.</p>

      <section className="card">
        <h2 className="section-title">
          <Package size={18} aria-hidden /> What are you shipping?
        </h2>
        <div className="grid-2">
          <TextField
            className="span-2"
            label="Title"
            placeholder="e.g. Teak dining set, 20 sacks of coffee"
            value={title}
            onChange={setTitle}
            error={errors.title}
          />
          <Field label="Category" error={errors.category}>
            {(id) => (
              <select id={id} value={category} onChange={(e) => setCategory(e.target.value as CargoCategory)}>
                {CARGO_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <MoneyField
            label="Declared value (optional)"
            value={declaredValue}
            onChange={setDeclaredValue}
            hint="For insurance and carrier liability"
            error={errors.declaredValueIdr}
          />
          <Field className="span-2" label="Handling notes (optional)" error={errors.description}>
            {(id) => (
              <textarea
                id={id}
                rows={2}
                maxLength={1000}
                placeholder="Packing, stacking, forklift needed, keep dry…"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            )}
          </Field>
        </div>

        <h3 className="subsection-title">Packages</h3>
        {errors.packages && <p className="field-error">{errors.packages}</p>}
        <div className="package-list">
          {packages.map((line, i) => {
            const err = (k: string) => errors[`packages.${i}.${k}`]
            return (
              <div className="package-row" key={i}>
                <NumberInput label="Qty" step="1" min={1} value={line.quantity} onChange={(n) => updateLine(i, { quantity: n })} error={err('quantity')} />
                <NumberInput label="Length" suffix="cm" value={line.lengthCm} onChange={(n) => updateLine(i, { lengthCm: n })} error={err('lengthCm')} />
                <NumberInput label="Width" suffix="cm" value={line.widthCm} onChange={(n) => updateLine(i, { widthCm: n })} error={err('widthCm')} />
                <NumberInput label="Height" suffix="cm" value={line.heightCm} onChange={(n) => updateLine(i, { heightCm: n })} error={err('heightCm')} />
                <NumberInput label="Weight each" suffix="kg" value={line.weightKg} onChange={(n) => updateLine(i, { weightKg: n })} error={err('weightKg')} />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove package line ${i + 1}`}
                  disabled={packages.length === 1}
                  onClick={() => setPackages((ls) => ls.filter((_, j) => j !== i))}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            )
          })}
        </div>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => setPackages((ls) => [...ls, newLine()])}>
          <Plus size={16} aria-hidden /> Add another size
        </button>
        <div className="totals" aria-live="polite">
          <div>
            <span>Pieces</span>
            <strong>{summary.pieces}</strong>
          </div>
          <div>
            <span>Actual weight</span>
            <strong>{formatKg(summary.actualWeightKg)}</strong>
          </div>
          <div>
            <span>Volume</span>
            <strong>{summary.volumeM3} m³</strong>
          </div>
          <div>
            <span>Chargeable ({MODE_INFO[mode].label.toLowerCase()})</span>
            <strong>{formatKg(summary.chargeableWeightKg[mode])}</strong>
          </div>
        </div>
      </section>

      <section className="card">
        <h2 className="section-title">
          <MapPin size={18} aria-hidden /> Pickup
        </h2>
        <AddressFields
          prefix="pickup"
          value={pickup}
          errors={errors}
          onChange={(next) => {
            setPickupReadyAt((t) => rezone(t, tzOf(pickup), tzOf(next)))
            setCustomClose((t) => rezone(t, tzOf(pickup), tzOf(next)))
            setPickup(next)
          }}
        />
        <ZonedDateTimeField label="Goods ready for pickup from" tz={pickupTz} valueIso={pickupReadyAt} onChange={setPickupReadyAt} error={errors.pickupReadyAt} />
      </section>

      <section className="card">
        <h2 className="section-title">
          <MapPin size={18} aria-hidden /> Delivery
        </h2>
        <AddressFields
          prefix="delivery"
          value={delivery}
          errors={errors}
          onChange={(next) => {
            setDeliverBy((t) => rezone(t, tzOf(delivery), tzOf(next)))
            setDelivery(next)
          }}
        />
        <ZonedDateTimeField
          label="Guaranteed delivery by"
          tz={deliveryTz}
          valueIso={deliverBy}
          onChange={setDeliverBy}
          error={errors.deliverBy}
          minIso={pickupReadyAt}
          hint={`Latest acceptable arrival at the delivery address, in local time (${formatInZone(deliverBy, deliveryTz)}). Carriers must guarantee this or earlier.`}
        />
      </section>

      <section className="card">
        <h2 className="section-title">Shipping method</h2>
        <div className="mode-picker" role="radiogroup" aria-label="Preferred shipping method">
          {SHIPPING_MODES.map((m) => (
            <button
              type="button"
              role="radio"
              aria-checked={mode === m}
              key={m}
              className={`mode-option mode-${m}`}
              onClick={() => setMode(m)}
            >
              <ModeIcon mode={m} size={26} />
              <strong>{MODE_INFO[m].label}</strong>
              <span>{MODE_INFO[m].summary}</span>
              <em>{summary.pieces ? `${formatKg(summary.chargeableWeightKg[m])} chargeable` : '—'}</em>
            </button>
          ))}
        </div>
        {advice && (
          <p className="note note-info">
            <Info size={18} aria-hidden /> {advice}
          </p>
        )}
        <label className="check">
          <input type="checkbox" checked={acceptOtherModes} onChange={(e) => setAcceptOtherModes(e.target.checked)} />
          <span>
            Also accept bids by other methods
            <small>Carriers may propose a different mode if it meets your delivery time.</small>
          </span>
        </label>
      </section>

      <section className="card">
        <h2 className="section-title">
          <Gavel size={18} aria-hidden /> Auction
        </h2>
        <Field label="Bidding closes in" error={closePreset !== 'custom' ? errors.biddingClosesAt : undefined}>
          {() => (
            <div className="chips" role="radiogroup" aria-label="Bidding closes in">
              {CLOSE_PRESETS.map((p) => (
                <button type="button" role="radio" aria-checked={closePreset === p.id} key={p.id} className="chip-toggle" onClick={() => setClosePreset(p.id)}>
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </Field>
        {closePreset === 'custom' && (
          <ZonedDateTimeField label="Bidding closes at" tz={pickupTz} valueIso={customClose} onChange={setCustomClose} error={errors.biddingClosesAt} />
        )}
        <MoneyField
          label="Maximum budget (optional)"
          value={budget}
          onChange={setBudget}
          placeholder="No limit"
          error={errors.maxBudgetIdr}
          hint={budget ? `Bids above ${formatIdr(budget)} are rejected.` : 'Carriers see this as a price ceiling.'}
        />
        <p className="muted small">
          A new lowest bid in the last 5 minutes extends bidding by 5 minutes, so nobody wins by sniping. You choose the winner — it
          doesn't have to be the cheapest.
        </p>
      </section>

      {create.error && !(create.error instanceof ApiError && Object.keys(create.error.fields).length) && <ErrorNote error={create.error} />}
      {Object.keys(errors).length > 0 && <p className="field-error center">Please fix the highlighted fields.</p>}

      <div className="submit-bar">
        <span className="submit-summary">
          <ModeIcon mode={mode} size={18} /> {summary.pieces} pcs · {formatKg(summary.chargeableWeightKg[mode])} chargeable
        </span>
        <button className="btn btn-accent" disabled={create.isPending}>
          {create.isPending ? 'Publishing…' : 'Publish for bidding'}
        </button>
      </div>
    </form>
  )
}
