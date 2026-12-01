import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

const API = 'http://localhost:8080/api/trips'
const CAR = 'https://routing.openstreetmap.de/routed-car'
const MODES = {
  car: { label: 'Car', url: CAR, cost: 'fuel' },
  bike: { label: 'Bike', url: CAR, cost: 'fuel' },
  bus: { label: 'Bus', url: CAR, cost: 'bus' },
  cycle: { label: 'Cycle', url: 'https://routing.openstreetmap.de/routed-bike', cost: 'free' },
  walk: { label: 'Walk', url: 'https://routing.openstreetmap.de/routed-foot', cost: 'free' },
}

const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]

const CATS = {
  nature: { label: 'Nature', color: '#059669' },
  attraction: { label: 'Spots', color: '#f59e0b' },
  temple: { label: 'Temples', color: '#7c3aed' },
  stay: { label: 'Stays', color: '#0ea5e9' },
}

async function geocode(place) {
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(place)}&format=json&countrycodes=in&limit=1`
  )
  const data = await res.json()
  if (!data.length) throw new Error(`"${place}" kedaikkala`)
  return [parseFloat(data[0].lon), parseFloat(data[0].lat)]
}

async function overpass(query) {
  for (const url of OVERPASS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(query),
      })
      if (!res.ok) continue
      const data = await res.json()
      return data.elements || []
    } catch (e) {
      // next server try pannum
    }
  }
  return null
}

function spotsQuery([lon, lat]) {
  return `[out:json][timeout:25];(
nwr["tourism"~"attraction|viewpoint|museum|zoo|theme_park|picnic_site"]["name"](around:15000,${lat},${lon});
nwr["waterway"="waterfall"]["name"](around:30000,${lat},${lon});
nwr["natural"~"peak|beach"]["name"](around:25000,${lat},${lon});
nwr["historic"~"monument|castle|fort|ruins|memorial"]["name"](around:15000,${lat},${lon});
nwr["amenity"="place_of_worship"]["name"]["wikidata"](around:15000,${lat},${lon});
);out center 100;`
}

function staysQuery([lon, lat]) {
  return `[out:json][timeout:25];(
nwr["tourism"~"hotel|guest_house|hostel|motel|resort|apartment"]["name"](around:8000,${lat},${lon});
);out center 60;`
}

function kmBetween([lon1, lat1], [lon2, lat2]) {
  const R = 6371
  const rad = (d) => (d * Math.PI) / 180
  const dLat = rad(lat2 - lat1)
  const dLon = rad(lon2 - lon1)
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}

function categorize(t) {
  if (/hotel|guest_house|hostel|motel|resort|apartment/.test(t.tourism || '')) return 'stay'
  if (t.amenity === 'place_of_worship') return 'temple'
  if (
    t.waterway === 'waterfall' ||
    t.natural === 'peak' ||
    t.natural === 'beach' ||
    t.tourism === 'viewpoint' ||
    t.tourism === 'picnic_site'
  )
    return 'nature'
  return 'attraction'
}

function toPlaces(elements, dest) {
  const seen = new Set()
  const out = []
  for (const el of elements) {
    const tags = el.tags || {}
    const lat = el.lat ?? el.center?.lat
    const lng = el.lon ?? el.center?.lon
    if (!tags.name || lat == null || lng == null) continue
    const key = tags.name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      id: el.type + el.id,
      name: tags.name,
      cat: categorize(tags),
      lat,
      lng,
      km: kmBetween(dest, [lng, lat]),
      phone: tags.phone || tags['contact:phone'] || '',
    })
  }
  return out
}

function pick(places, filter) {
  const list = filter === 'all' ? places : places.filter((p) => p.cat === filter)
  return [...list].sort((a, b) => a.km - b.km)
}

function formatTime(mins) {
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h} hr ${m} min` : `${m} min`
}

const money = (x) => `₹${Math.round(x).toLocaleString('en-IN')}`

function Num({ label, value, set }) {
  return (
    <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
      <span>{label}</span>
      <input
        type="number"
        min="0"
        value={value}
        onChange={(e) => set(e.target.value === '' ? 0 : Number(e.target.value))}
        style={{ width: 80, padding: 4, borderRadius: 4, border: '1px solid #ccc' }}
      />
    </label>
  )
}

export default function Planner({ token, user, onLogout }) {
  const mapContainer = useRef(null)
  const mapRef = useRef(null)
  const markersRef = useRef([])
  const placeMarkersRef = useRef([])
  const [start, setStart] = useState('Coimbatore')
  const [end, setEnd] = useState('Ooty')
  const [mode, setMode] = useState('car')
  const [info, setInfo] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [places, setPlaces] = useState([])
  const [placesLoading, setPlacesLoading] = useState(false)
  const [placesError, setPlacesError] = useState('')
  const [filter, setFilter] = useState('all')
  const [destName, setDestName] = useState('')

  const [savedTrips, setSavedTrips] = useState([])
  const [saveMsg, setSaveMsg] = useState('')

  const [roundTrip, setRoundTrip] = useState(false)
  const [people, setPeople] = useState(1)
  const [days, setDays] = useState(1)
  const [mileage, setMileage] = useState(15)
  const [fuelPrice, setFuelPrice] = useState(100)
  const [toll, setToll] = useState(0)
  const [busRate, setBusRate] = useState(2)
  const [rooms, setRooms] = useState(1)
  const [stayPerNight, setStayPerNight] = useState(1000)
  const [foodPerDay, setFoodPerDay] = useState(400)
  const [other, setOther] = useState(0)

  const authHeader = { Authorization: 'Bearer ' + token }

  useEffect(() => {
    const map = new maplibregl.Map({
      container: mapContainer.current,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [78.5, 21],
      zoom: 3.5,
      minZoom: 1.5,
      maxZoom: 19,
      renderWorldCopies: false,
    })
    map.addControl(new maplibregl.NavigationControl())
    map.addControl(new maplibregl.ScaleControl())
    map.on('load', () => {
      map.addSource('route', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      })
      map.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#2563eb', 'line-width': 5 },
      })
    })
    mapRef.current = map
    return () => map.remove()
  }, [])

  useEffect(() => {
    loadTrips()
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    placeMarkersRef.current.forEach((m) => m.remove())
    placeMarkersRef.current = pick(places, filter).map((p) =>
      new maplibregl.Marker({ color: CATS[p.cat].color, scale: 0.7 })
        .setLngLat([p.lng, p.lat])
        .setPopup(new maplibregl.Popup({ offset: 20 }).setText(p.name))
        .addTo(map)
    )
  }, [places, filter])

  async function loadTrips() {
    try {
      const res = await fetch(API, { headers: authHeader })
      if (res.status === 401) {
        onLogout()
        return
      }
      if (!res.ok) throw new Error()
      setSavedTrips(await res.json())
    } catch (e) {
      setSaveMsg('Backend run aagala (localhost:8080)')
    }
  }

  function pickMode(key) {
    setMode(key)
    if (key === 'car') setMileage(15)
    if (key === 'bike') setMileage(40)
  }

  async function loadPlaces(dest) {
    setPlaces([])
    setPlacesError('')
    setPlacesLoading(true)
    const [spots, stays] = await Promise.all([
      overpass(spotsQuery(dest)),
      overpass(staysQuery(dest)),
    ])
    if (spots === null && stays === null) {
      setPlacesError('Places load aagala, konja neram kazhichu thirumba try pannu')
    } else {
      setPlaces(toPlaces([...(spots || []), ...(stays || [])], dest))
    }
    setPlacesLoading(false)
  }

  async function findRoute() {
    setError('')
    setInfo(null)
    setLoading(true)
    try {
      const map = mapRef.current
      if (!map.getSource('route')) throw new Error('Map innum load aagala, 2 sec wait pannu')
      const a = await geocode(start)
      const b = await geocode(end)
      const url = `${MODES[mode].url}/route/v1/driving/${a[0]},${a[1]};${b[0]},${b[1]}?overview=full&geometries=geojson`
      const res = await fetch(url)
      const data = await res.json()
      if (data.code !== 'Ok') throw new Error('Route kedaikkala')
      const route = data.routes[0]

      map.getSource('route').setData({ type: 'Feature', geometry: route.geometry })

      markersRef.current.forEach((m) => m.remove())
      markersRef.current = [
        new maplibregl.Marker({ color: '#16a34a' }).setLngLat(a).addTo(map),
        new maplibregl.Marker({ color: '#dc2626' }).setLngLat(b).addTo(map),
      ]

      const bounds = new maplibregl.LngLatBounds()
      route.geometry.coordinates.forEach((c) => bounds.extend(c))
      map.fitBounds(bounds, { padding: 80 })

      setInfo({
        km: route.distance / 1000,
        time: formatTime(Math.round(route.duration / 60)),
      })
      setDestName(end)
      setFilter('all')
      setSaveMsg('')
      loadPlaces(b)
    } catch (e) {
      setError(e.message)
    }
    setLoading(false)
  }

  function flyTo(p) {
    mapRef.current.flyTo({ center: [p.lng, p.lat], zoom: 14 })
  }

  const cost = MODES[mode].cost
  const km = info ? info.km : 0
  const tripKm = roundTrip ? km * 2 : km
  let travel = 0
  if (cost === 'fuel') travel = (tripKm / (mileage || 1)) * fuelPrice + toll
  if (cost === 'bus') travel = tripKm * busRate * people
  const nights = Math.max(days - 1, 0)
  const stay = nights * stayPerNight * rooms
  const food = days * people * foodPerDay
  const total = travel + stay + food + other
  const perPerson = people ? total / people : total
  const visible = pick(places, filter)

  async function saveTrip() {
    setSaveMsg('Save aagudhu...')
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({
          startPlace: start,
          endPlace: end,
          travelMode: mode,
          distanceKm: Number(km.toFixed(1)),
          people,
          days,
          total: Math.round(total),
        }),
      })
      if (res.status === 401) {
        onLogout()
        return
      }
      if (!res.ok) throw new Error()
      setSaveMsg('Trip save aagiduchu ✅')
      loadTrips()
    } catch (e) {
      setSaveMsg('Save aagala. Backend run aagudha paaru (localhost:8080)')
    }
  }

  async function deleteTrip(id) {
    try {
      await fetch(`${API}/${id}`, { method: 'DELETE', headers: authHeader })
      loadTrips()
    } catch (e) {
      setSaveMsg('Delete aagala')
    }
  }

  function openTrip(t) {
    setStart(t.startPlace)
    setEnd(t.endPlace)
    if (MODES[t.travelMode]) pickMode(t.travelMode)
    setPeople(t.people)
    setDays(t.days)
    setInfo(null)
    setSaveMsg('Trip load aagiduchu. Find Route click pannu')
  }

  const box = { padding: 8, borderRadius: 6, border: '1px solid #ccc', width: '100%', boxSizing: 'border-box', marginBottom: 8 }

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh' }}>
      <div ref={mapContainer} style={{ width: '100%', height: '100%' }} />
      <div style={{ position: 'absolute', top: 12, left: 12, width: 310, maxHeight: 'calc(100vh - 24px)', overflowY: 'auto', boxSizing: 'border-box', background: 'white', padding: 12, borderRadius: 10, boxShadow: '0 2px 10px rgba(0,0,0,0.3)', fontFamily: 'sans-serif', fontSize: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <b style={{ fontSize: 18 }}>Vazhio</b>
          <span style={{ fontSize: 12, color: '#475569' }}>
            {user.name}{' '}
            <button onClick={onLogout} style={{ marginLeft: 4, padding: '2px 8px', borderRadius: 6, border: '1px solid #94a3b8', background: 'white', cursor: 'pointer' }}>
              Logout
            </button>
          </span>
        </div>
        <input style={{ ...box, marginTop: 8 }} value={start} onChange={(e) => setStart(e.target.value)} placeholder="Start place" />
        <input style={box} value={end} onChange={(e) => setEnd(e.target.value)} placeholder="Destination" />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {Object.entries(MODES).map(([key, m]) => (
            <button key={key} onClick={() => pickMode(key)} style={{ flex: '1 1 28%', padding: 8, borderRadius: 6, border: '1px solid #2563eb', cursor: 'pointer', background: mode === key ? '#2563eb' : 'white', color: mode === key ? 'white' : '#2563eb' }}>
              {m.label}
            </button>
          ))}
        </div>
        <button onClick={findRoute} disabled={loading} style={{ width: '100%', padding: 10, borderRadius: 6, border: 'none', background: '#16a34a', color: 'white', cursor: 'pointer' }}>
          {loading ? 'Thedudhu...' : 'Find Route'}
        </button>
        {error && <p style={{ color: '#dc2626', margin: '8px 0 0' }}>{error}</p>}

        {info && (
          <div style={{ marginTop: 10, borderTop: '1px solid #ddd', paddingTop: 8 }}>
            <p style={{ margin: '0 0 8px' }}>
              Distance: <b>{info.km.toFixed(1)} km</b><br />
              Time (one way): <b>{info.time}</b>
            </p>

            <b>Near {destName}</b>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, margin: '6px 0' }}>
              {['all', ...Object.keys(CATS)].map((k) => (
                <button key={k} onClick={() => setFilter(k)} style={{ padding: '4px 8px', borderRadius: 14, border: '1px solid #64748b', cursor: 'pointer', fontSize: 12, background: filter === k ? '#334155' : 'white', color: filter === k ? 'white' : '#334155' }}>
                  {k === 'all' ? 'All' : CATS[k].label} ({k === 'all' ? places.length : places.filter((p) => p.cat === k).length})
                </button>
              ))}
            </div>
            {placesLoading && <p style={{ margin: '6px 0' }}>Places thedudhu...</p>}
            {placesError && <p style={{ color: '#dc2626', margin: '6px 0' }}>{placesError}</p>}
            <div style={{ maxHeight: 220, overflowY: 'auto' }}>
              {visible.map((p) => (
                <div key={p.id} onClick={() => flyTo(p)} style={{ display: 'flex', gap: 6, padding: '6px 0', borderBottom: '1px solid #eee', cursor: 'pointer' }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: CATS[p.cat].color, marginTop: 4, flexShrink: 0 }} />
                  <div>
                    <div>{p.name}</div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>
                      {p.km.toFixed(1)} km from {destName}
                      {p.phone ? ` • ${p.phone}` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div style={{ borderTop: '1px solid #ddd', marginTop: 10, paddingTop: 8 }}>
              <b>Budget</b>
              <label style={{ display: 'block', margin: '6px 0' }}>
                <input type="checkbox" checked={roundTrip} onChange={(e) => setRoundTrip(e.target.checked)} /> Round trip
              </label>
              <Num label="People" value={people} set={setPeople} />
              <Num label="Days" value={days} set={setDays} />
              {cost === 'fuel' && (
                <>
                  <Num label="Mileage (km/l)" value={mileage} set={setMileage} />
                  <Num label="Fuel price (₹/l)" value={fuelPrice} set={setFuelPrice} />
                  <Num label="Toll total (₹)" value={toll} set={setToll} />
                </>
              )}
              {cost === 'bus' && <Num label="Bus fare (₹/km/person)" value={busRate} set={setBusRate} />}
              <Num label="Rooms" value={rooms} set={setRooms} />
              <Num label="Stay (₹/night/room)" value={stayPerNight} set={setStayPerNight} />
              <Num label="Food (₹/person/day)" value={foodPerDay} set={setFoodPerDay} />
              <Num label="Other (₹)" value={other} set={setOther} />

              <div style={{ background: '#f1f5f9', padding: 8, borderRadius: 6, marginTop: 8 }}>
                Travel: <b>{money(travel)}</b><br />
                Stay: <b>{money(stay)}</b><br />
                Food: <b>{money(food)}</b><br />
                Other: <b>{money(other)}</b><br />
                <hr />
                Total: <b>{money(total)}</b><br />
                Per person: <b>{money(perPerson)}</b>
              </div>

              <button onClick={saveTrip} style={{ width: '100%', marginTop: 8, padding: 10, borderRadius: 6, border: 'none', background: '#7c3aed', color: 'white', cursor: 'pointer' }}>
                Save Trip
              </button>
            </div>
          </div>
        )}

        <div style={{ borderTop: '1px solid #ddd', marginTop: 12, paddingTop: 8 }}>
          <b>Saved Trips ({savedTrips.length})</b>
          {saveMsg && <p style={{ margin: '6px 0', color: '#475569' }}>{saveMsg}</p>}
          {savedTrips.map((t) => (
            <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, padding: '6px 0', borderBottom: '1px solid #eee' }}>
              <div onClick={() => openTrip(t)} style={{ cursor: 'pointer' }}>
                <div>{t.startPlace} → {t.endPlace}</div>
                <div style={{ fontSize: 12, color: '#64748b' }}>
                  {t.travelMode} • {t.distanceKm} km • {money(t.total)}
                </div>
              </div>
              <button onClick={() => deleteTrip(t.id)} style={{ border: 'none', background: 'transparent', color: '#dc2626', cursor: 'pointer', fontSize: 16 }}>
                ✕
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}