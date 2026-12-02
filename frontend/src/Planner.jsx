import { useEffect, useState } from 'react'
import { MODES } from './routing.js'
import PlaceInput from './PlaceInput.jsx'

const API = (import.meta.env.VITE_API_URL || 'http://localhost:8080') + '/api/trips'
const FLAG = { car: 'd', bike: 'd', truck: 'd', bus: 'r', train: 'r', cycle: 'b', walk: 'w' }
const MODE_NOTE = {
  bike: 'Map-la car route theriyum. Bike (two-wheeler) route-ku keela "Google Maps-la open pannu" click pannu.',
  truck: 'Google-la truck mode illa. Map car route thaan. Truck-ku diesel budget mattum.',
  cycle: 'Google India-la cycling directions illa.',
  bus: 'Bus/transit data ooru-ku ooru maarum.',
  train: 'Train/transit data ooru-ku ooru maarum.',
}
const NEAR = [
  ['🏨 Stays', 'hotels'],
  ['🍽️ Food', 'restaurants'],
  ['⛽ Petrol', 'petrol pump'],
  ['🏧 ATM', 'atm'],
  ['🏥 Hospital', 'hospital'],
  ['🌄 Tourist', 'tourist attractions'],
  ['🛕 Temples', 'temples'],
  ['🏖️ Beaches', 'beaches'],
  ['🚌 Bus stand', 'bus stand'],
  ['🚉 Railway', 'railway station'],
  ['⚡ EV charging', 'ev charging station'],
  ['🅿️ Parking', 'parking'],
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
  if (!data.length) throw new Error('not found')
  return [parseFloat(data[0].lon), parseFloat(data[0].lat)]
}

const money = (x) => `₹${Math.round(x).toLocaleString('en-IN')}`
const mk = (text, pt) => ({ text, coords: pt ? pt.coords : null })
const ref = (p) => (p.coords ? `${p.coords[1]},${p.coords[0]}` : encodeURIComponent(p.text))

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
  const [start, setStart] = useState('Coimbatore')
  const [end, setEnd] = useState('Ooty')
  const [startPt, setStartPt] = useState(null)
  const [endPt, setEndPt] = useState(null)
  const [stops, setStops] = useState([])
  const [mode, setMode] = useState('car')
  const [plan, setPlan] = useState(null)
  const [viewKind, setViewKind] = useState(null)
  const [searchText, setSearchText] = useState('')
  const [searchQ, setSearchQ] = useState('')
  const [mapType, setMapType] = useState('m')
  const [traffic, setTraffic] = useState(false)
  const [error, setError] = useState('')
  const [weather, setWeather] = useState(null)
  const [kmInput, setKmInput] = useState('')
  const [savedTrips, setSavedTrips] = useState([])
  const [saveMsg, setSaveMsg] = useState('')
  const [isMobile, setIsMobile] = useState(window.innerWidth < 700)
  const [collapsed, setCollapsed] = useState(false)
  const [history, setHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('vazhio_history') || '[]')
    } catch (e) {
      return []
    }
  })

  const [roundTrip, setRoundTrip] = useState(false)
  const [people, setPeople] = useState(1)
  const [days, setDays] = useState(1)
  const [mileage, setMileage] = useState(15)
  const [fuelPrice, setFuelPrice] = useState(100)
  const [toll, setToll] = useState(0)
  const [busRate, setBusRate] = useState(2)
  const [ticket, setTicket] = useState(0)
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
    if (qs.get('from') && qs.get('to')) loadShared(qs)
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

  async function loadWeather(c) {
    setWeather(null)
    try {
      const r = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${c[1]}&longitude=${c[0]}&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`
      )
      if (!r.ok) throw new Error()
      setWeather(await r.json())
    } catch (e) {
      setWeather(null)
    }
  }

  async function weatherFor(to) {
    let c = to.coords
    if (!c) {
      try {
        c = await geocode(to.text)
      } catch (e) {
        setWeather(null)
        return
      }
    }
    loadWeather(c)
  }

  function findRoute() {
    setError('')
    setSaveMsg('')
    if (!start.trim() || !end.trim()) {
      setError('Start and Destination rendum podu')
      return
    }
    const mids = stops.filter((s) => s.text.trim()).map((s) => mk(s.text.trim(), s.pt))
    const p = { from: mk(start.trim(), startPt), to: mk(end.trim(), endPt), mids }
    setPlan(p)
    setViewKind('dir')
    if (isMobile) setCollapsed(true)
    weatherFor(p.to)
    addHistory({
      type: 'route',
      label: `${p.from.text} → ${p.to.text}`,
      from: p.from.text,
      to: p.to.text,
      fc: p.from.coords,
      tc: p.to.coords,
      v: mids.map((m) => m.text),
    })
  }

  function loadShared(qs) {
    const parse = (s) => s.split(',').map(Number)
    const fc = qs.get('fc') ? parse(qs.get('fc')) : null
    const tc = qs.get('tc') ? parse(qs.get('tc')) : null
    const from = qs.get('from')
    const to = qs.get('to')
    const texts = qs.get('v') ? qs.get('v').split('|') : []
    const m = MODES[qs.get('m')] && qs.get('m') !== 'ship' ? qs.get('m') : 'car'
    setStart(from)
    setEnd(to)
    setStartPt(fc ? { coords: fc } : null)
    setEndPt(tc ? { coords: tc } : null)
    setStops(texts.map((t) => ({ text: t, pt: null })))
    setMode(m)
    const p = {
      from: { text: from, coords: fc },
      to: { text: to, coords: tc },
      mids: texts.map((t) => ({ text: t, coords: null })),
    }
    setPlan(p)
    setViewKind('dir')
    weatherFor(p.to)
  }

  function pickMode(key) {
    setMode(key)
    if (key === 'car') setMileage(15)
    if (key === 'bike') setMileage(40)
    if (key === 'truck') setMileage(5)
    if (key === 'bus') setBusRate(2)
    if (key === 'train') setBusRate(0.6)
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
function addHistory(item) {
    setHistory((h) => {
      const next = [item, ...h.filter((x) => x.label !== item.label)].slice(0, 10)
      try {
        localStorage.setItem('vazhio_history', JSON.stringify(next))
      } catch (e) {}
      return next
    })
  }

  function clearHistory() {
    setHistory([])
    try {
      localStorage.removeItem('vazhio_history')
    } catch (e) {}
  }

  function openHistory(h) {
    if (h.type === 'search') {
      setSearchText(h.q)
      setSearchQ(h.q)
      setViewKind('search')
      return
    }
    const texts = h.v || []
    setStart(h.from)
    setEnd(h.to)
    setStartPt(h.fc ? { coords: h.fc } : null)
    setEndPt(h.tc ? { coords: h.tc } : null)
    setStops(texts.map((t) => ({ text: t, pt: null })))
    const p = {
      from: { text: h.from, coords: h.fc || null },
      to: { text: h.to, coords: h.tc || null },
      mids: texts.map((t) => ({ text: t, coords: null })),
    }
    setPlan(p)
    setViewKind('dir')
    weatherFor(p.to)
  }

  function goMode(key) {
    pickMode(key)
    findRoute()
  }

  function swap() {
    setStart(end)
    setEnd(start)
    setStartPt(endPt)
    setEndPt(startPt)
  }

  function googleSearch() {
    const q = searchText.trim()
    if (!q) return
    setSearchQ(q)
    setViewKind('search')
    addHistory({ type: 'search', label: '🔍 ' + q, q })
  }

  function searchNear(term) {
    const place = plan ? plan.to.text : end
    setSearchQ(`${term} near ${place}`)
    setViewKind('search')
  }

  function shareLink() {
    if (!plan) return
    const q = new URLSearchParams({ from: plan.from.text, to: plan.to.text, m: mode })
    if (plan.from.coords) q.set('fc', plan.from.coords.join(','))
    if (plan.to.coords) q.set('tc', plan.to.coords.join(','))
    if (plan.mids.length) q.set('v', plan.mids.map((x) => x.text).join('|'))
    const url = `${window.location.origin}${window.location.pathname}?${q}`
    navigator.clipboard.writeText(url).then(
      () => setSaveMsg('Link copy aagiduchu ✅ Paste panni share pannu'),
      () => setSaveMsg(url)
    )
  }

  function gLink(navigate) {
    const wp = plan.mids.length ? '&waypoints=' + plan.mids.map(ref).join('|') : ''
    return `https://www.google.com/maps/dir/?api=1&origin=${ref(plan.from)}&destination=${ref(plan.to)}&travelmode=${MODES[mode].g}${wp}${navigate ? '&dir_action=navigate' : ''}`
  }

  function embedSrc() {
    const t = `&t=${mapType}${traffic ? '&layer=t' : ''}&output=embed`
    if (viewKind === 'search' && searchQ) {
      return `https://maps.google.com/maps?q=${encodeURIComponent(searchQ)}${t}`
    }
    if (viewKind === 'dir' && plan) {
      const dest = [...plan.mids, plan.to].map(ref).join('+to:')
      return `https://maps.google.com/maps?saddr=${ref(plan.from)}&daddr=${dest}&dirflg=${FLAG[mode] || 'd'}${t}`
    }
    return `https://maps.google.com/maps?ll=21,78.5&z=5${t}`
  }

  const km = Number(kmInput) || 0
  const cost = MODES[mode].cost
  const tripKm = roundTrip ? km * 2 : km
  let travel = 0
  if (cost === 'fuel') travel = (tripKm / (mileage || 1)) * fuelPrice + toll
  if (cost === 'bus' || cost === 'train') {
    travel = ticket > 0 ? ticket * people * (roundTrip ? 2 : 1) : tripKm * busRate * people
  }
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
    setPlan(null)
    setViewKind(null)
    setStart(t.startPlace)
    setEnd(t.endPlace)
    setStartPt(null)
    setEndPt(null)
    setStops([])
    if (MODES[t.travelMode] && t.travelMode !== 'ship') setMode(t.travelMode)
    setPeople(t.people)
    setDays(t.days)
    setKmInput(String(t.distanceKm || ''))
    setSaveMsg('Trip load aagiduchu. Find Route click pannu')
  }
  const sheet = isMobile
    ? { position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: collapsed ? 64 : '60vh', overflowY: collapsed ? 'hidden' : 'auto', boxSizing: 'border-box', background: 'white', padding: 12, borderRadius: '14px 14px 0 0', boxShadow: '0 -2px 10px rgba(0,0,0,0.3)', fontFamily: 'sans-serif', fontSize: 14, zIndex: 3 }
    : { position: 'absolute', top: 12, left: 12, width: 310, maxHeight: 'calc(100vh - 24px)', overflowY: 'auto', boxSizing: 'border-box', background: 'white', padding: 12, borderRadius: 10, boxShadow: '0 2px 10px rgba(0,0,0,0.3)', fontFamily: 'sans-serif', fontSize: 14, zIndex: 3 }

  const btn = { padding: 6, borderRadius: 6, border: '1px solid #94a3b8', background: 'white', cursor: 'pointer' }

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

      <div style={{ position: 'absolute', top: 12, right: 12, display: 'flex', gap: 6, zIndex: 2, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        {MAP_TYPES.map(([t, label]) => (
          <button
            key={t}
            onClick={() => setMapType(t)}
            style={{ padding: '6px 10px', borderRadius: 8, border: 'none', background: mapType === t ? '#2563eb' : 'white', color: mapType === t ? 'white' : '#1e293b', boxShadow: '0 2px 8px rgba(0,0,0,0.3)', cursor: 'pointer', fontFamily: 'sans-serif', fontSize: 12 }}
          >
            {label}
          </button>
        ))}
        <button
          onClick={() => setTraffic(!traffic)}
          style={{ padding: '6px 10px', borderRadius: 8, border: 'none', background: traffic ? '#dc2626' : 'white', color: traffic ? 'white' : '#1e293b', boxShadow: '0 2px 8px rgba(0,0,0,0.3)', cursor: 'pointer', fontFamily: 'sans-serif', fontSize: 12 }}
        >
          🚦 Traffic
        </button>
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

        <div style={{ display: 'flex', gap: 4, marginBottom: 10 }}>
          <input
            value={searchText}
            placeholder="🔍 Edhaavadhu ooru / place (Google)"
            onChange={(e) => setSearchText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && googleSearch()}
            style={{ flex: 1, padding: 8, borderRadius: 6, border: '1px solid #ccc', boxSizing: 'border-box', minWidth: 0 }}
          />
          <button onClick={googleSearch} style={{ ...btn, padding: '6px 10px' }}>Go</button>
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
          <button onClick={locateMe} style={{ ...btn, flex: 1 }}>📍 My location</button>
          <button onClick={swap} style={{ ...btn, flex: 1 }}>⇅ Swap</button>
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

        <div style={{ display: 'flex', gap: 4, marginTop: 8 }}>
          {[
            ['car', '🚗', 'Car'],
            ['bike', '🏍️', 'Bike'],
            ['train', '🚆', 'Train'],
            ['bus', '🚌', 'Bus'],
            ['walk', '🚶', 'Walk'],
          ].map(([key, icon, label]) => (
            <button
              key={key}
              onClick={() => goMode(key)}
              style={{ flex: 1, padding: '6px 2px', borderRadius: 8, border: '1px solid #2563eb', cursor: 'pointer', background: mode === key && plan ? '#2563eb' : 'white', color: mode === key && plan ? 'white' : '#2563eb', lineHeight: 1.3 }}
            >
              <div style={{ fontSize: 16 }}>{icon}</div>
              <div style={{ fontSize: 10 }}>{label}</div>
            </button>
          ))}
        </div>
        {MODE_NOTE[mode] && <p style={{ fontSize: 11, color: '#64748b', margin: '6px 0 0' }}>{MODE_NOTE[mode]}</p>}
        {MODE_NOTE[mode] && <p style={{ fontSize: 11, color: '#64748b', margin: '0 0 8px' }}>{MODE_NOTE[mode]}</p>}

        <button onClick={findRoute} style={{ width: '100%', padding: 10, borderRadius: 6, border: 'none', background: '#16a34a', color: 'white', cursor: 'pointer' }}>
          Find Route
        </button>
        {error && <p style={{ color: '#dc2626', margin: '8px 0 0' }}>{error}</p>}

        {viewKind === 'search' && plan && (
          <button onClick={() => setViewKind('dir')} style={{ ...btn, width: '100%', marginTop: 8 }}>
            ← Route-ku thirumba po
          </button>
        )}

        {plan && (
          <div style={{ marginTop: 10, borderTop: '1px solid #ddd', paddingTop: 8 }}>
            <a href={gLink(false)} target="_blank" rel="noreferrer" style={{ fontSize: 13, display: 'block' }}>
              Google Maps-la open pannu ({MODES[mode].label}) ↗
            </a>
            <a href={gLink(true)} target="_blank" rel="noreferrer" style={{ fontSize: 13, display: 'block', marginTop: 4 }}>
              ▶️ Navigation start (phone) ↗
            </a>
            {(mode === 'bus' || mode === 'train') && (
              <div style={{ background: '#fefce8', border: '1px solid #fde68a', borderRadius: 8, padding: 8, marginTop: 8, fontSize: 13 }}>
                <b>{mode === 'bus' ? '🚌 Bus info & ticket' : '🚆 Train info & ticket'}</b>
                {mode === 'bus' ? (
                  <>
                    <a href="https://www.tnstc.in/" target="_blank" rel="noreferrer" style={{ display: 'block', marginTop: 4 }}>
                      TNSTC (Tamil Nadu govt bus) ↗
                    </a>
                    <a href="https://www.redbus.in/" target="_blank" rel="noreferrer" style={{ display: 'block', marginTop: 4 }}>
                      redBus (private + govt bus) ↗
                    </a>
                  </>
                ) : (
                  <a href="https://www.irctc.co.in/nget/train-search" target="_blank" rel="noreferrer" style={{ display: 'block', marginTop: 4 }}>
                    IRCTC train search + booking ↗
                  </a>
                )}
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                  {plan.from.text} → {plan.to.text}. Antha site-la ithe route podu, fare paathu keela Ticket fare-la podu.
                </div>
              </div>
            )}
            <button onClick={shareLink} style={{ display: 'block', width: '100%', marginTop: 8, padding: 8, borderRadius: 6, border: '1px solid #2563eb', background: 'white', color: '#2563eb', cursor: 'pointer' }}>
              🔗 Share link copy pannu
            </button>

            {weather && weather.current && (
              <div style={{ background: '#f0f9ff', borderRadius: 8, padding: 8, margin: '8px 0', fontSize: 13 }}>
                <b>Weather at {plan.to.text}</b>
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

            <div style={{ borderTop: '1px solid #ddd', marginTop: 10, paddingTop: 8 }}>
              <b>Budget</b>
              <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '6px 0' }}>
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
              <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6 }}>
                Google map-la route-oda km paathu inga podu, budget correct-ah varum.
              </div>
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
                <>
                  <Num label="Ticket fare (₹/person)" value={ticket} set={setTicket} />
                  <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6 }}>
                    Ticket price (redBus/IRCTC) pottaa exact. Illana Distance (km) x fare/km use aagum.
                  </div>
                  <Num label={`${MODES[mode].label} fare (₹/km/person)`} value={busRate} set={setBusRate} />
                </>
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
{history.length > 0 && (
          <div style={{ borderTop: '1px solid #ddd', marginTop: 12, paddingTop: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <b>🕘 Recent</b>
              <button onClick={clearHistory} style={{ border: 'none', background: 'transparent', color: '#dc2626', cursor: 'pointer', fontSize: 12 }}>
                Clear
              </button>
            </div>
            {history.map((h) => (
              <div key={h.label} onClick={() => openHistory(h)} style={{ padding: '6px 0', borderBottom: '1px solid #eee', cursor: 'pointer', fontSize: 13 }}>
                {h.label}
              </div>
            ))}
          </div>
        )}

        <div style={{ borderTop: '1px solid #ddd', marginTop: 12, paddingTop: 8 }}>
          <b>Near {plan ? plan.to.text : end}</b>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, margin: '6px 0' }}>
            {NEAR.map(([label, term]) => (
              <button key={term} onClick={() => searchNear(term)} style={{ padding: '4px 8px', borderRadius: 14, border: '1px solid #64748b', cursor: 'pointer', fontSize: 12, background: 'white', color: '#334155' }}>
                {label}
              </button>
            ))}
          </div>
        </div>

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