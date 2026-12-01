export const CATS = {
  nature: { label: 'Nature', color: '#16a34a' },
  attraction: { label: 'Attractions', color: '#2563eb' },
  temple: { label: 'Worship', color: '#f59e0b' },
  stay: { label: 'Stays', color: '#7c3aed' },
}

export function kmBetween(a, b) {
  const R = 6371
  const rad = (x) => (x * Math.PI) / 180
  const dLat = rad(b[1] - a[1])
  const dLng = rad(b[0] - a[0])
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function pick(list, filter) {
  return filter === 'all' ? list : list.filter((p) => p.cat === filter)
}

const MIRRORS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
]
const STAY = /hotel|guest_house|hostel|resort|motel|apartment/
const ATTR = /attraction|viewpoint|museum|zoo|theme_park|picnic_site/

function buildQuery(lat, lng) {
  const a = `around:15000,${lat},${lng}`
  const w = `around:8000,${lat},${lng}`
  return `[out:json][timeout:25];(
nwr["natural"~"peak|waterfall|beach|cave_entrance|spring"]["name"](${a});
nwr["tourism"~"attraction|viewpoint|museum|zoo|theme_park|picnic_site"]["name"](${a});
nwr["tourism"~"hotel|guest_house|hostel|resort|motel|apartment"]["name"](${a});
nwr["amenity"="place_of_worship"]["name"](${w});
);out center 400;`
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function queryOnce(q) {
  const body = 'data=' + encodeURIComponent(q)
  for (const url of MIRRORS) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 15000)
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        signal: ctrl.signal,
      })
      if (res.ok) return await res.json()
    } catch (e) {
      /* next mirror */
    } finally {
      clearTimeout(timer)
    }
  }
  throw new Error('all mirrors failed')
}
async function queryOverpass(q) {
  try {
    return await queryOnce(q)
  } catch (e) {
    await wait(3000)
    return await queryOnce(q)
  }
}

function classify(t) {
  if (t.tourism && STAY.test(t.tourism)) return 'stay'
  if (t.amenity === 'place_of_worship') return 'temple'
  if (t.natural) return 'nature'
  if (t.tourism && ATTR.test(t.tourism)) return 'attraction'
  return null
}

function toPlace(el, dest) {
  const t = el.tags || {}
  const cat = classify(t)
  const lat = el.lat ?? el.center?.lat
  const lng = el.lon ?? el.center?.lon
  if (!cat || !t.name || lat == null || lng == null) return null
  return {
    id: el.type + el.id,
    cat,
    name: t.name,
    sub: t.tourism || t.natural || t.religion || '',
    phone: t.phone || t['contact:phone'] || '',
    website: t.website || t['contact:website'] || '',
    lat,
    lng,
    km: kmBetween(dest, [lng, lat]),
  }
}

export async function fetchPlaces(dest, onUpdate) {
  const [lng, lat] = dest
  const key = `vazhio_places_v2_${lat.toFixed(2)}_${lng.toFixed(2)}`
  try {
    const cached = JSON.parse(localStorage.getItem(key) || 'null')
    if (cached && Date.now() - cached.t < 24 * 3600 * 1000) {
      onUpdate(cached.list)
      return 0
    }
  } catch (e) {
    /* ignore */
  }

  try {
    const data = await queryOverpass(buildQuery(lat, lng))
    const seen = new Set()
    const list = (data.elements || [])
      .map((el) => toPlace(el, dest))
      .filter(Boolean)
      .filter((p) => {
        const k = p.cat + p.name + p.lat.toFixed(3)
        if (seen.has(k)) return false
        seen.add(k)
        return true
      })
      .sort((a, b) => a.km - b.km)
    onUpdate(list)
    try {
      localStorage.setItem(key, JSON.stringify({ t: Date.now(), list }))
    } catch (e) {
      /* ignore */
    }
    return 0
  } catch (e) {
    return 1
  }
}