import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import {
  ISLAND_GROUPS,
  PROVINCES,
  TIME_ZONES,
  formatIdr,
  formatInZone,
  utcIsoToWallTime,
  wallTimeToUtcIso,
  type TimeZoneCode
} from '@shipme/shared'

export function Field({
  label,
  error,
  hint,
  children,
  className = ''
}: {
  label: ReactNode
  error?: string
  hint?: ReactNode
  children: (id: string, describedBy: string | undefined) => ReactNode
  className?: string
}) {
  const id = useId()
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  return (
    <div className={`field${error ? ' field-invalid' : ''} ${className}`}>
      <label htmlFor={id}>{label}</label>
      {children(id, describedBy)}
      {error ? (
        <small id={`${id}-error`} className="field-error">
          {error}
        </small>
      ) : (
        hint && (
          <small id={`${id}-hint`} className="field-hint">
            {hint}
          </small>
        )
      )}
    </div>
  )
}

type TextProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & {
  label: ReactNode
  value: string
  onChange: (value: string) => void
  error?: string
  hint?: ReactNode
}

export function TextField({ label, value, onChange, error, hint, className, ...rest }: TextProps) {
  return (
    <Field label={label} error={error} hint={hint} className={className}>
      {(id, describedBy) => (
        <input
          id={id}
          value={value}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
          {...rest}
        />
      )}
    </Field>
  )
}

/** Rupiah amount typed as "1.250.000"; reports whole rupiah or null when empty. */
export function MoneyField({
  label,
  value,
  onChange,
  error,
  hint,
  placeholder
}: {
  label: ReactNode
  value: number | null
  onChange: (value: number | null) => void
  error?: string
  hint?: ReactNode
  placeholder?: string
}) {
  const shown = value === null ? '' : formatIdr(value).replace('Rp ', '')
  return (
    <Field label={label} error={error} hint={hint}>
      {(id, describedBy) => (
        <div className="input-affix">
          <span className="affix">Rp</span>
          <input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            placeholder={placeholder}
            value={shown}
            aria-invalid={!!error}
            aria-describedby={describedBy}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, 13)
              onChange(digits ? Number(digits) : null)
            }}
          />
        </div>
      )}
    </Field>
  )
}

/** Numeric input that keeps what the user typed (e.g. "12.") while reporting a number or NaN. */
export function NumberInput({
  value,
  onChange,
  label,
  error,
  suffix,
  step = 'any',
  min = 0
}: {
  value: number
  onChange: (n: number) => void
  label: string
  error?: string
  suffix?: string
  step?: string
  min?: number
}) {
  return (
    <label className={`num${error ? ' field-invalid' : ''}`} title={error}>
      <span className="num-label">{label}</span>
      <span className="input-affix">
        <input
          type="number"
          inputMode="decimal"
          min={min}
          step={step}
          value={Number.isNaN(value) ? '' : value}
          aria-invalid={!!error}
          aria-label={label}
          onChange={(e) => onChange(e.target.value === '' ? Number.NaN : Number(e.target.value))}
        />
        {suffix && <span className="affix">{suffix}</span>}
      </span>
    </label>
  )
}

/**
 * A date-time picked as local wall-clock time at a place in Indonesia. The value in and out is a
 * UTC ISO string; the picker shows (and the label names) the place's zone — WIB, WITA or WIT.
 */
export function ZonedDateTimeField({
  label,
  valueIso,
  tz,
  onChange,
  error,
  hint,
  minIso
}: {
  label: string
  valueIso: string
  tz: TimeZoneCode
  onChange: (iso: string) => void
  error?: string
  hint?: ReactNode
  minIso?: string
}) {
  return (
    <Field
      label={
        <>
          {label} <span className="tz-tag" title={TIME_ZONES[tz].name}>{tz}</span>
        </>
      }
      error={error}
      hint={hint ?? (valueIso ? formatInZone(valueIso, tz) : undefined)}
    >
      {(id, describedBy) => (
        <input
          id={id}
          type="datetime-local"
          value={valueIso ? utcIsoToWallTime(valueIso, tz) : ''}
          min={minIso ? utcIsoToWallTime(minIso, tz) : undefined}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          onChange={(e) => e.target.value && onChange(wallTimeToUtcIso(e.target.value, tz))}
        />
      )}
    </Field>
  )
}

export function ProvinceSelect({
  label,
  value,
  onChange,
  error,
  allowAny
}: {
  label: string
  value: string
  onChange: (id: string) => void
  error?: string
  allowAny?: string
}) {
  return (
    <Field label={label} error={error}>
      {(id, describedBy) => (
        <select id={id} value={value} aria-invalid={!!error} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)}>
          <option value="">{allowAny ?? 'Choose province…'}</option>
          {ISLAND_GROUPS.map((island) => (
            <optgroup key={island} label={island}>
              {PROVINCES.filter((p) => p.island === island).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      )}
    </Field>
  )
}
