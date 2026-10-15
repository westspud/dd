import { getProvince, type AddressInput } from '@shipme/shared'
import { ProvinceSelect, TextField } from './fields'

export type AddressDraft = Omit<AddressInput, 'provinceId'> & { provinceId: AddressInput['provinceId'] | '' }

export const emptyAddress = (): AddressDraft => ({
  contactName: '',
  phone: '',
  street: '',
  district: '',
  city: '',
  provinceId: '',
  postalCode: '',
  notes: ''
})

export function AddressFields({
  prefix,
  value,
  onChange,
  errors
}: {
  prefix: string
  value: AddressDraft
  onChange: (next: AddressDraft) => void
  errors: Record<string, string>
}) {
  const set = (key: keyof AddressDraft) => (v: string) => onChange({ ...value, [key]: v })
  const err = (key: string) => errors[`${prefix}.${key}`]
  return (
    <div className="grid-2">
      <TextField label="Contact name" autoComplete="name" value={value.contactName} onChange={set('contactName')} error={err('contactName')} />
      <TextField
        label="Phone / WhatsApp"
        type="tel"
        autoComplete="tel"
        placeholder="0812 3456 7890"
        value={value.phone}
        onChange={set('phone')}
        error={err('phone')}
      />
      <TextField
        className="span-2"
        label="Street address"
        placeholder="Jl. Merdeka No. 10, RT 01/RW 02"
        autoComplete="street-address"
        value={value.street}
        onChange={set('street')}
        error={err('street')}
      />
      <TextField label="Kelurahan / Kecamatan" value={value.district} onChange={set('district')} error={err('district')} />
      <TextField label="Kota / Kabupaten" value={value.city} onChange={set('city')} error={err('city')} />
      <ProvinceSelect
        label="Province"
        value={value.provinceId}
        onChange={(id) => onChange({ ...value, provinceId: id as AddressDraft['provinceId'] })}
        error={err('provinceId')}
      />
      <TextField
        label="Postal code"
        inputMode="numeric"
        maxLength={5}
        placeholder="10110"
        autoComplete="postal-code"
        value={value.postalCode}
        onChange={(v) => set('postalCode')(v.replace(/\D/g, ''))}
        error={err('postalCode')}
        hint={value.provinceId ? `${getProvince(value.provinceId).island} · ${getProvince(value.provinceId).tz}` : undefined}
      />
      <TextField
        className="span-2"
        label="Landmark / notes for the driver (optional)"
        placeholder="e.g. blue gate opposite Indomaret, loading dock at the back"
        value={value.notes ?? ''}
        onChange={set('notes')}
        error={err('notes')}
      />
    </div>
  )
}
