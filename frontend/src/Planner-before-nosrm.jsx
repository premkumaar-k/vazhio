
import { useEffect, useRef, useState } from 'react'
import { MODES, fetchRoutes, fetchSummary, formatDist, formatShort } from './routing.js'
import PlaceInput from './PlaceInput.jsx'

const API = 'http://localhost:8080/api/trips'
const TRUCK_FACTOR = 1.4
const TRAIN_KMPH = 55
const FLAG = { car: 'd', bike: 'd', truck: 'd', bus: 'r', train: 'r', cycle: 'b', walk: 'w' }
const NEAR = [
  ['🏨 Stays', 'hotels'],
  ['🍽️ Food', 'restaurants'],
  ['⛽ Petrol', 'petrol pump'],
  ['🏧 ATM', 'atm'],
  ['🏥 Hospital', 'hospital'],
  ['🌄 Tourist', 'tourist attractions'],
]
const MAP_TYPES = [
  ['m', '🗺️ Map'],
  ['k', '🛰️ Satellite'],
  ['p', '⛰️ Terrain'],
]

async function geocode(place) {
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(place)}&format=json&countrycodes=in&limit=1`
  )
  const data = await res.json()
  if (!data.length) throw new Error(`"${place}" kedaikkala`)
  return [parseFloat(data[0].lon), parseFloat(data[0].lat)]
}

const money = (x) => `₹${Math.round(x).toLocaleString('en-IN')}`

function wxText(c) {
  if (c === 0) return '☀️ Clear'
  if (c <= 3) return '⛅ Cloudy'
  if (c <= 48) return '🌫️ Fog'
  if (c <= 57) return '🌦️ Drizzle'
  if (c <= 67) return '🌧️ Rain'
  if (c <= 77) return '❄️ Snow'
  if (c <= 82) return '🌧️ Showers'
  return '⛈️ Thunderstorm'
}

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
  const pts = useRef(null)

  const [start, setStart] = useState('Coimbatore')
  const [end, setEnd] = useState('Ooty')
  const [startPt, setStartPt] = useState(null)
  const [endPt, setEndPt] = useState(null)
  const [stops, setStops] = useState([])
  const [mode, setMode] = useState('car')
  const [summary, setSummary] = useState(null)
  const [kmInput, setKmInput] = useState('')
  const [modeTimes, setModeTimes] = useState({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [view, setView] = useState(null)
  const [mapType, setMapType] = useState('m')
  const [destName, setDestName] = useState('')
  const [weather, setWeather] = useState(null)
  const [savedTrips, setSavedTrips] = useState([])
  const [saveMsg, setSaveMsg] = useState('')
  const [isMobile, setIsMobile] = useState(window.innerWidth < 700)
  const [collapsed, setCollapsed] = useState(false)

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
    const onResize = () => setIsMobile(window.innerWidth < 700)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    loadTrips()
    const qs = new URLSearchParams(window.location.search)
    if (qs.get('a') && qs.get('b')) loadShared(qs)
  }, [])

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

  async function loadWeather(b) {
    setWeather(null)
    try {
      const r = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${b[1]}&longitude=${b[0]}&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`
      )
      if (!r.ok) throw new Error()
      setWeather(await r.json())
    } catch (e) {
      setWeather(null)
    }
  }

  async function calc(modeKey, a, b, mids) {
    const all = [a, ...mids, b]
    const legs = await Promise.all(
      all.slice(0, -1).map((p, i) => fetchRoutes(modeKey, p, all[i + 1]))
    )
    const first = legs.map((l) => l[0])
    const distance = first.reduce((s, r) => s + r.distance, 0)
    let duration = first.reduce((s, r) => s + r.duration, 0)
    if (modeKey === 'truck') duration *= TRUCK_FACTOR
    if (modeKey === 'train') duration = distance / (TRAIN_KMPH / 3.6)
    const via = mids.length ? `${mids.length} stop${mids.length > 1 ? 's' : ''}` : first[0].via
    setSummary({ distance, duration, via })
    setKmInput(String((distance / 1000).toFixed(1)))
    setModeTimes((prev) => ({ ...prev, [MODES[modeKey].key]: { distance, duration } }))
  }

  async function loadTimes(activeMode, a, b) {
    const activeKey = MODES[activeMode].key
    const keys = ['car', 'cycle', 'walk'].filter((k) => k !== activeKey)
    const results = await Promise.all(keys.map((k) => fetchSummary(k, a, b)))
    setModeTimes((prev) => {
      const next = { ...prev }
      keys.forEach((k, i) => {
        if (results[i]) next[k] = results[i]
      })
      if (next.car && !next.truck) {
        next.truck = { distance: next.car.distance, duration: next.car.duration * TRUCK_FACTOR }
      }
      if (next.car && !next.train) {
        next.train = { distance: next.car.distance, duration: next.car.distance / (TRAIN_KMPH / 3.6) }
      }
      return next
    })
  }

  async function findRoute() {
    setError('')
    setLoading(true)
    setSummary(null)
    setModeTimes({})
    try {
      const a = startPt ? startPt.coords : await geocode(start)
      const b = endPt ? endPt.coords : await geocode(end)
      const mids = []
      for (const s of stops) {
        if (!s.text.trim()) continue
        mids.push(s.pt ? s.pt.coords : await geocode(s.text))
      }
      pts.current = { a, b, mids }
      setDestName(end)
      setSaveMsg('')
      setView({ kind: 'dir', a, b, mids })
      loadWeather(b)
      await calc(mode, a, b, mids)
      if (!mids.length) loadTimes(mode, a, b)
    } catch (e) {
      setError(e.message)
    }
    setLoading(false)
  }

  async function loadShared(qs) {
    const parse = (s) => s.split(',').map(Number)
    const a = parse(qs.get('a'))
    const b = parse(qs.get('b'))
    const mids = qs.get('v') ? qs.get('v').split(';').map(parse) : []
    const m = MODES[qs.get('m')] && qs.get('m') !== 'ship' ? qs.get('m') : 'car'
    const en = qs.get('en') || 'Destination'
    setStart(qs.get('sn') || 'Start')
    setEnd(en)
    setStartPt({ coords: a })
    setEndPt({ coords: b })
    setMode(m)
    setStops(mids.map((c, i) => ({ text: `Stop ${i + 1}`, pt: { coords: c } })))
    pts.current = { a, b, mids }
    setDestName(en)
    setView({ kind: 'dir', a, b, mids })
    loadWeather(b)
    setLoading(true)
    try {
      await calc(m, a, b, mids)
    } catch (e) {
      setError(e.message)
    }
    setLoading(false)
  }

  async function pickMode(key) {
    const kind = (k) => (k === 'truck' || k === 'train' ? k : MODES[k].url)
    const sameRoute = kind(key) === kind(mode)
    setMode(key)
    if (key === 'car') setMileage(15)
    if (key === 'bike') setMileage(40)
    if (key === 'truck') setMileage(5)
    if (key === 'bus') setBusRate(2)
    if (key === 'train') setBusRate(0.6)
    if (pts.current && !sameRoute) {
      setLoading(true)
      setError('')
      try {
        await calc(key, pts.current.a, pts.current.b, pts.current.mids)
      } catch (e) {
        setError(e.message)
      }
      setLoading(false)
    }
  }

  function locateMe() {
    if (!navigator.geolocation) {
      setError('Indha browser-la location support illa')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setStart('My location')
        setStartPt({ coords: [pos.coords.longitude, pos.coords.latitude] })
      },
      () => setError('Location permission kudukkala. Browser-la Allow pannu'),
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  function swap() {
    setStart(end)
    setEnd(start)
    setStartPt(endPt)
    setEndPt(startPt)
  }

  function shareLink() {
    if (!pts.current) return
    const { a, b, mids } = pts.current
    const q = new URLSearchParams({ a: a.join(','), b: b.join(','), m: mode, sn: start, en: end })
    if (mids.length) q.set('v', mids.map((c) => c.join(',')).join(';'))
    const url = `${window.location.origin}${window.location.pathname}?${q}`
    navigator.clipboard.writeText(url).then(
      () => setSaveMsg('Link copy aagiduchu ✅ Paste panni share pannu'),
      () => setSaveMsg(url)
    )
  }

  function searchNear(term) {
    if (!pts.current) return
    const b = pts.current.b
    setView({ kind: 'search', q: `${term} near ${b[1]},${b[0]}`, c: b })
  }

  function backToRoute() {
    if (!pts.current) return
    setView({ kind: 'dir', a: pts.current.a, b: pts.current.b, mids: pts.current.mids })
  }

  function embedSrc() {
    const ll = (c) => `${c[1]},${c[0]}`
    if (!view) return `https://maps.google.com/maps?ll=21,78.5&z=5&t=${mapType}&output=embed`
    if (view.kind === 'search') {
      return `https://maps.google.com/maps?q=${encodeURIComponent(view.q)}&ll=${ll(view.c)}&z=14&t=${mapType}&output=embed`
    }
    const dest = [...view.mids, view.b].map(ll).join('+to:')
    return `https://maps.google.com/maps?saddr=${ll(view.a)}&daddr=${dest}&dirflg=${FLAG[mode] || 'd'}&t=${mapType}&output=embed`
  }
const km = Number(kmInput) || 0
  const cost = MODES[mode].cost
  const tripKm = roundTrip ? km * 2 : km
  let travel = 0
  if (cost === 'fuel') travel = (tripKm / (mileage || 1)) * fuelPrice + toll
  if (cost === 'bus' || cost === 'train') travel = tripKm * busRate * people
  const nights = Math.max(days - 1, 0)
  const stay = nights * stayPerNight * rooms
  const food = days * people * foodPerDay
  const total = travel + stay + food + other
  const perPerson = people ? total / people : total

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
    pts.current = null
    setSummary(null)
    setView(null)
    setStart(t.startPlace)
    setEnd(t.endPlace)
    setStartPt(null)
    setEndPt(null)
    setStops([])
    if (MODES[t.travelMode] && t.travelMode !== 'ship') setMode(t.travelMode)
    setPeople(t.people)
    setDays(t.days)
    setSaveMsg('Trip load aagiduchu. Find Route click pannu')
  }
  const sheet = isMobile
    ? { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: collapsed ? 64 : '60vh', overflowY: collapsed ? 'hidden' : 'auto', boxSizing: 'border-box', background: 'white', padding: 12, borderRadius: '14px 14px 0 0', boxShadow: '0 -2px 10px rgba(0,0,0,0.3)', fontFamily: 'sans-serif', fontSize: 14, zIndex: 3 }
    : { position: 'absolute', top: 12, left: 12, width: 310, maxHeight: 'calc(100vh - 24px)', overflowY: 'auto', boxSizing: 'border-box', background: 'white', padding: 12, borderRadius: 10, boxShadow: '0 2px 10px rgba(0,0,0,0.3)', fontFamily: 'sans-serif', fontSize: 14, zIndex: 3 }

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh' }}>
      <iframe
        title="Google Map"
        src={embedSrc()}
        style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 0 }}
        loading="lazy"
        allowFullScreen
        referrerPolicy="no-referrer-when-downgrade"
      />

      <div style={{ position: 'absolute', top: 12, right: 12, display: 'flex', gap: 6, zIndex: 2 }}>
        {MAP_TYPES.map(([t, label]) => (
          <button
            key={t}
            onClick={() => setMapType(t)}
            style={{ padding: '6px 10px', borderRadius: 8, border: 'none', background: mapType === t ? '#2563eb' : 'white', color: mapType === t ? 'white' : '#1e293b', boxShadow: '0 2px 8px rgba(0,0,0,0.3)', cursor: 'pointer', fontFamily: 'sans-serif', fontSize: 12 }}
          >
            {label}
          </button>
        ))}
      </div>

      <div style={sheet}>
        {isMobile && (
          <div onClick={() => setCollapsed(!collapsed)} style={{ textAlign: 'center', cursor: 'pointer', color: '#64748b', fontSize: 12, marginBottom: 6 }}>
            {collapsed ? '▲ Open' : '▼ Hide'}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <b style={{ fontSize: 18 }}>Vazhio</b>
          <span style={{ fontSize: 12, color: '#475569' }}>
            {user.name}{' '}
            <button onClick={onLogout} style={{ marginLeft: 4, padding: '2px 8px', borderRadius: 6, border: '1px solid #94a3b8', background: 'white', cursor: 'pointer' }}>
              Logout
            </button>
          </span>
        </div>

        <PlaceInput
          value={start}
          placeholder="Start place"
          onChange={(v) => {
            setStart(v)
            setStartPt(null)
          }}
          onPick={(it) => {
            setStart(it.label)
            setStartPt({ coords: it.coords })
          }}
        />
        <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
          <button onClick={locateMe} style={{ flex: 1, padding: 6, borderRadius: 6, border: '1px solid #94a3b8', background: 'white', cursor: 'pointer' }}>
            📍 My location
          </button>
          <button onClick={swap} style={{ flex: 1, padding: 6, borderRadius: 6, border: '1px solid #94a3b8', background: 'white', cursor: 'pointer' }}>
            ⇅ Swap
          </button>
        </div>
        {stops.map((s, i) => (
          <div key={i} style={{ display: 'flex', gap: 4, alignItems: 'flex-start' }}>
            <div style={{ flex: 1 }}>
              <PlaceInput
                value={s.text}
                placeholder={`Stop ${i + 1}`}
                onChange={(v) => setStops((arr) => arr.map((x, j) => (j === i ? { text: v, pt: null } : x)))}
                onPick={(it) =>
                  setStops((arr) => arr.map((x, j) => (j === i ? { text: it.label, pt: { coords: it.coords } } : x)))
                }
              />
            </div>
            <button
              onClick={() => setStops((arr) => arr.filter((_, j) => j !== i))}
              style={{ border: 'none', background: 'transparent', color: '#dc2626', cursor: 'pointer', fontSize: 16, marginTop: 6 }}
            >
              ✕
            </button>
          </div>
        ))}
        {stops.length < 5 && (
          <button
            onClick={() => setStops((arr) => [...arr, { text: '', pt: null }])}
            style={{ width: '100%', padding: 6, marginBottom: 8, borderRadius: 6, border: '1px dashed #94a3b8', background: 'white', cursor: 'pointer' }}
          >
            + Add stop
          </button>
        )}
        <PlaceInput
          value={end}
          placeholder="Destination"
          onChange={(v) => {
            setEnd(v)
            setEndPt(null)
          }}
          onPick={(it) => {
            setEnd(it.label)
            setEndPt({ coords: it.coords })
          }}
        />

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
          {Object.entries(MODES)
            .filter(([key]) => key !== 'ship')
            .map(([key, m]) => {
              const t = modeTimes[m.key]
              const approx = ['bike', 'bus', 'truck', 'train'].includes(key) ? '~' : ''
              return (
                <button
                  key={key}
                  onClick={() => pickMode(key)}
                  style={{ flex: '1 0 22%', padding: '6px 2px', borderRadius: 8, border: '1px solid #2563eb', cursor: 'pointer', background: mode === key ? '#2563eb' : 'white', color: mode === key ? 'white' : '#2563eb', lineHeight: 1.3 }}
                >
                  <div style={{ fontSize: 16 }}>{m.icon}</div>
                  <div style={{ fontSize: 10, opacity: 0.85 }}>{m.label}</div>
                </button>
              )
            })}
        </div>

        <button onClick={findRoute} disabled={loading} style={{ width: '100%', padding: 10, borderRadius: 6, border: 'none', background: '#16a34a', color: 'white', cursor: 'pointer' }}>
          {loading ? 'Thedudhu...' : 'Find Route'}
        </button>
        {error && <p style={{ color: '#dc2626', margin: '8px 0 0' }}>{error}</p>}

        {summary && (
          <div style={{ marginTop: 10, borderTop: '1px solid #ddd', paddingTop: 8 }}>
            <div style={{ padding: 8, borderRadius: 8, border: '2px solid #2563eb', background: '#eff6ff' }}>
              <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Distance (km)</span>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={kmInput}
                  onChange={(e) => setKmInput(e.target.value)}
                  style={{ width: 80, padding: 4, borderRadius: 4, border: '1px solid #ccc' }}
                />
              </label>
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                Exact time + km: map-la Google route paaru. Andha km-a inga podu, budget correct-ah varum.
              </div>
            </div>

            {weather && weather.current && (
              <div style={{ background: '#f0f9ff', borderRadius: 8, padding: 8, margin: '6px 0', fontSize: 13 }}>
                <b>Weather at {destName}</b>
                <div>
                  {wxText(weather.current.weather_code)} • {Math.round(weather.current.temperature_2m)}°C • 💨 {Math.round(weather.current.wind_speed_10m)} km/h
                </div>
                {weather.daily.time.map((d, i) => (
                  <div key={d} style={{ fontSize: 12, color: '#475569' }}>
                    {d.slice(5)}: {Math.round(weather.daily.temperature_2m_min[i])}–{Math.round(weather.daily.temperature_2m_max[i])}°C • 🌧️ {weather.daily.precipitation_probability_max[i] ?? 0}%
                  </div>
                ))}
              </div>
            )}

            {pts.current && (
              <a
                href={`https://www.google.com/maps/dir/?api=1&origin=${pts.current.a[1]},${pts.current.a[0]}&destination=${pts.current.b[1]},${pts.current.b[0]}&travelmode=${MODES[mode].g}${
                  pts.current.mids.length ? '&waypoints=' + pts.current.mids.map((m) => m[1] + ',' + m[0]).join('|') : ''
                }`}
                target="_blank"
                rel="noreferrer"
                style={{ fontSize: 13 }}
              >
                Google Maps-la thani tab-la open pannu ↗
              </a>
            )}
            <button onClick={shareLink} style={{ display: 'block', width: '100%', marginTop: 6, padding: 8, borderRadius: 6, border: '1px solid #2563eb', background: 'white', color: '#2563eb', cursor: 'pointer' }}>
              🔗 Share link copy pannu
            </button>

            <div style={{ borderTop: '1px solid #ddd', marginTop: 10, paddingTop: 8 }}>
              <b>Near {destName}</b>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, margin: '6px 0' }}>
                {NEAR.map(([label, term]) => (
                  <button key={term} onClick={() => searchNear(term)} style={{ padding: '4px 8px', borderRadius: 14, border: '1px solid #64748b', cursor: 'pointer', fontSize: 12, background: 'white', color: '#334155' }}>
                    {label}
                  </button>
                ))}
              </div>
              {view && view.kind === 'search' && (
                <button onClick={backToRoute} style={{ width: '100%', padding: 6, borderRadius: 6, border: '1px solid #94a3b8', background: 'white', cursor: 'pointer' }}>
                  ← Route-ku thirumba po
                </button>
              )}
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
              {(cost === 'bus' || cost === 'train') && (
                <Num label={`${MODES[mode].label} fare (₹/km/person)`} value={busRate} set={setBusRate} />
              )}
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