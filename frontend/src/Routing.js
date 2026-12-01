const CAR = 'https://routing.openstreetmap.de/routed-car'

export const MODES = {
  car: { label: 'Car', icon: '🚗', url: CAR, cost: 'fuel', key: 'car', g: 'driving' },
  bike: { label: 'Bike', icon: '🏍️', url: CAR, cost: 'fuel', key: 'car', g: 'driving' },
  truck: { label: 'Truck', icon: '🚛', url: CAR, cost: 'fuel', key: 'truck', g: 'driving' },
  train: { label: 'Train', icon: '🚆', url: CAR, cost: 'train', key: 'train', g: 'transit' },
  ship: { label: 'Ship', icon: '🚢', url: 'ship', cost: 'bus', key: 'ship', g: 'driving' },
  bus: { label: 'Bus', icon: '🚌', url: CAR, cost: 'bus', key: 'car', g: 'transit' },
  cycle: { label: 'Cycle', icon: '🚲', url: 'https://routing.openstreetmap.de/routed-bike', cost: 'free', key: 'cycle', g: 'bicycling' },
  walk: { label: 'Walk', icon: '🚶', url: 'https://routing.openstreetmap.de/routed-foot', cost: 'free', key: 'walk', g: 'walking' },
}

export function instruction(step) {
  const m = step.maneuver || {}
  const name = step.name || step.ref || ''
  const onto = name ? ` onto ${name}` : ''
  const on = name ? ` on ${name}` : ''
  const mod = m.modifier || ''
  switch (m.type) {
    case 'depart':
      return name ? `Head out on ${name}` : 'Start pannu'
    case 'arrive':
      return 'Destination vandhuduchu'
    case 'turn':
    case 'end of road':
      if (mod === 'uturn') return `Make a U-turn${on}`
      if (mod === 'straight' || !mod) return `Continue straight${on}`
      return `Turn ${mod}${onto}`
    case 'fork':
      return `Keep ${mod || 'straight'} at the fork${onto}`
    case 'merge':
      return `Merge${mod ? ' ' + mod : ''}${onto}`
    case 'on ramp':
      return `Take the ramp${onto}`
    case 'off ramp':
      return `Take the exit${onto}`
    case 'roundabout':
    case 'rotary':
    case 'roundabout turn':
      return m.exit
        ? `At the roundabout, take exit ${m.exit}${onto}`
        : `Enter the roundabout${onto}`
    default:
      return `Continue${mod && mod !== 'straight' ? ' ' + mod : ''}${on}`
  }
}

function viaName(steps) {
  const sums = {}
  for (const s of steps) {
    const n = s.name || s.ref
    if (n) sums[n] = (sums[n] || 0) + s.distance
  }
  let best = ''
  let max = 0
  for (const [n, d] of Object.entries(sums)) {
    if (d > max) {
      best = n
      max = d
    }
  }
  return best
}
export async function fetchRoutes(modeKey, a, b) {
  const url = `${MODES[modeKey].url}/route/v1/driving/${a[0]},${a[1]};${b[0]},${b[1]}?overview=full&geometries=geojson&alternatives=true&steps=true`
  const res = await fetch(url)
  if (!res.ok) throw new Error('Route server busy, konja neram kazhichu try pannu')
  const data = await res.json()
  if (data.code !== 'Ok' || !data.routes || !data.routes.length) throw new Error('Route kedaikkala')
  return data.routes.slice(0, 3).map((r) => {
    const raw = (r.legs && r.legs[0] && r.legs[0].steps) || []
    return {
      geometry: r.geometry,
      distance: r.distance,
      duration: r.duration,
      via: viaName(raw),
      steps: raw.map((s) => ({ text: instruction(s), distance: s.distance })),
    }
  })
}

export async function fetchSummary(modeKey, a, b) {
  try {
    const url = `${MODES[modeKey].url}/route/v1/driving/${a[0]},${a[1]};${b[0]},${b[1]}?overview=false`
    const res = await fetch(url)
    const data = await res.json()
    if (data.code !== 'Ok' || !data.routes || !data.routes.length) return null
    return { distance: data.routes[0].distance, duration: data.routes[0].duration }
  } catch (e) {
    return null
  }
}

export function formatShort(sec) {
  const mins = Math.round(sec / 60)
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

export function formatDist(m) {
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`
}