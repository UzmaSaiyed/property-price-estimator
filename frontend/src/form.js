// Form state, client-side checks (same limits as the backend) and the request body.

export const EMPTY_FORM = {
  locality: '',
  bedrooms: '',
  bathrooms: '',
  area_sqft: '',
  area_type: '',
  property_age: '',
  facing: '',
  floor: '',
  total_floors: '',
  amenities: {}, // { lift: true, gym: false, ... } every amenity, once the options have loaded
}

// Fields that live under "More details", so it can open when one has an error.
export const MORE_DETAIL_FIELDS = ['property_age', 'facing', 'floor', 'total_floors']

/** Every amenity key -> ticked, with the given typical ones ticked. */
export function amenityDefaults(amenityOptions, typical) {
  const ticked = new Set(typical)
  return Object.fromEntries(amenityOptions.map(({ key }) => [key, ticked.has(key)]))
}

const isWhole = (value) => /^\d+$/.test(String(value).trim())

export function validate(form) {
  const errors = {}

  if (!form.locality.trim()) errors.locality = 'Enter a locality.'
  if (!form.bedrooms) errors.bedrooms = 'Select bedrooms.'
  if (!form.bathrooms) errors.bathrooms = 'Select bathrooms.'
  if (!form.area_type) errors.area_type = 'Select an area type.'

  const area = Number(form.area_sqft)
  if (form.area_sqft === '') errors.area_sqft = 'Enter the area.'
  else if (!Number.isFinite(area) || area < 100 || area > 20000) errors.area_sqft = 'Area must be between 100 and 20,000 sq ft.'

  if (form.floor !== '' && (!isWhole(form.floor) || Number(form.floor) > 150)) {
    errors.floor = 'Use a whole number from 0 (ground) to 150.'
  }
  if (form.total_floors !== '' && (!isWhole(form.total_floors) || Number(form.total_floors) < 1 || Number(form.total_floors) > 150)) {
    errors.total_floors = 'Use a whole number from 1 to 150.'
  }
  if (!errors.floor && !errors.total_floors && form.floor !== '' && form.total_floors !== ''
      && Number(form.floor) > Number(form.total_floors)) {
    errors.floor = "Floor can't be higher than the building's total floors."
  }

  return errors
}

/** The JSON body for POST /predict. Blank optional fields are left out. */
export function buildPayload(form) {
  const payload = {
    locality: form.locality.trim(),
    bedrooms: Number(form.bedrooms),
    bathrooms: Number(form.bathrooms),
    area_sqft: Number(form.area_sqft),
    area_type: form.area_type,
  }
  if (form.property_age) payload.property_age = form.property_age
  if (form.facing) payload.facing = form.facing
  if (form.floor !== '') payload.floor = Number(form.floor)
  if (form.total_floors !== '') payload.total_floors = Number(form.total_floors)

  // Every amenity is sent as true/false, so the model uses exactly what the form shows.
  const keys = Object.keys(form.amenities)
  if (keys.length) payload.amenities = Object.fromEntries(keys.map((key) => [key, Boolean(form.amenities[key])]))

  return payload
}
