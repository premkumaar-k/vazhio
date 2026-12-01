import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { CATS, fetchPlaces, pick } from './places.js'
import { MODES, fetchRoutes, fetchSummary, formatDist, formatShort } from './Routing.js'
import PlaceInput from './PlaceInput.jsx'

const API = 'http://localhost:8080/api/trips'
const TRUCK_FACTOR = 1.4
const TRAIN_KMPH = 55
async function geocode(place) {
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(place)}&format=json&countrycodes=in&limit=1`
  )
  const data = await res.json()
  if (!data.length) throw new Error(`"${place}" kedaikkala`)
  return [parseFloat(data[0].lon), parseFloat(data[0].lat)]
}

const money = (x) => `₹${Math.round(x).toLocaleString('en-IN')}`
const SHIP_KNOTS = 18

async function shipRoute(a, b) {
  const { seaRoute } = await import('searoute-ts')
 let r
  try {
    r = seaRoute(a, b, { units: 'kilometers', speedKnots: SHIP_KNOTS })
  } catch (e) {
    throw new Error('Ship route-ku rendu port/kadarkarai city venum (example: Chennai → Port Blair, Mumbai → Kochi)')
  }
  const p = r.properties
  const s1 = p.originSnapKm || 0
  const s2 = p.destinationSnapKm || 0
  if (Math.max(s1, s2) > 300) {
    throw new Error('Indha idam kadal-ku romba dhooram. Port city select pannu (Chennai, Kochi, Mumbai, Visakhapatnam, Port Blair)')
  }
  return [
    {
      geometry: { type: 'LineString', coordinates: [a, ...r.geometry.coordinates, b] },
      distance: (p.length + s1 + s2) * 1000,
      duration: p.durationHours * 3600,
      via: `sea lane • port-ku ~${Math.round(s1)} + ${Math.round(s2)} km`,
      steps: [],
    },
  ]
}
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
  const mapContainer = useRef(null)
  const mapRef = useRef(null)
  const markersRef = useRef([])
  const placeMarkersRef = useRef([])
  const reqId = useRef(0)
  const lastDest = useRef(null)
  const pts = useRef(null)

  const [start, setStart] = useState('Coimbatore')
  const [end, setEnd] = useState('Ooty')
  const [startPt, setStartPt] = useState(null)
  const [endPt, setEndPt] = useState(null)
  const [mode, setMode] = useState('car')
  const [routes, setRoutes] = useState([])
  const [selected, setSelected] = useState(0)
  const [modeTimes, setModeTimes] = useState({})
  const [showSteps, setShowSteps] = useState(false)
  const [sat, setSat] = useState(false)
  const [menu, setMenu] = useState(null)
  const [stops, setStops] = useState([])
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
const [rail, setRail] = useState(false)
  const [weather, setWeather] = useState(null)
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
      map.addSource('routes', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      })

      map.addSource('sat', {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        maxzoom: 19,
        attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
      })
      map.addLayer({ id: 'sat-layer', type: 'raster', source: 'sat', layout: { visibility: 'none' } })
     map.addSource('rail', {
        type: 'raster',
        tiles: [
          'https://a.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png',
          'https://b.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png',
          'https://c.tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png',
        ],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© OpenRailwayMap',
      })
      map.addLayer({ id: 'rail-layer', type: 'raster', source: 'rail', layout: { visibility: 'none' } })
      const layout = { 'line-join': 'round', 'line-cap': 'round' }
      map.addLayer({
        id: 'routes-alt',
        type: 'line',
        source: 'routes',
        filter: ['==', ['get', 'selected'], 0],
        layout,
        paint: { 'line-color': '#94a3b8', 'line-width': 6 },
      })
      map.addLayer({
        id: 'routes-main',
        type: 'line',
        source: 'routes',
        filter: ['==', ['get', 'selected'], 1],
        layout,
        paint: { 'line-color': '#2563eb', 'line-width': 6 },
      })
      map.on('click', 'routes-alt', (e) => {
        const f = e.features && e.features[0]
        if (f) setSelected(f.properties.idx)
      })
      map.on('mouseenter', 'routes-alt', () => {
        map.getCanvas().style.cursor = 'pointer'
      })
      map.on('mouseleave', 'routes-alt', () => {
        map.getCanvas().style.cursor = ''
        
      })
    })
    map.on('contextmenu', (e) =>
      setMenu({ x: e.point.x, y: e.point.y, lng: e.lngLat.lng, lat: e.lngLat.lat })
    )
    map.on('click', () => setMenu(null))
    map.on('movestart', () => setMenu(null))
    mapRef.current = map
    return () => map.remove()
  }, [])

  useEffect(() => {
    loadTrips()
  }, [])
useEffect(() => {
    const qs = new URLSearchParams(window.location.search)
    if (!(qs.get('a') && qs.get('b'))) return
    const map = mapRef.current
    const run = () => loadShared(qs)
    if (map.loaded() && map.getSource('routes')) run()
    else map.once('load', run)
  }, [])
  useEffect(() => {
    const map = mapRef.current
    if (!map || !map.getSource('routes')) return
    map.getSource('routes').setData({
      type: 'FeatureCollection',
      features: routes.map((r, i) => ({
        type: 'Feature',
        properties: { idx: i, selected: i === selected ? 1 : 0 },
        geometry: r.geometry,
      })),
    })
  }, [routes, selected])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    placeMarkersRef.current.forEach((m) => m.remove())
    placeMarkersRef.current = pick(places, filter)
      .slice(0, 80)
      .map((p) =>
        new maplibregl.Marker({ color: CATS[p.cat].color, scale: 0.7 })
          .setLngLat([p.lng, p.lat])
          .setPopup(new maplibregl.Popup({ offset: 20 }).setText(p.name))
          .addTo(map)
      )
  }, [places, filter])
useEffect(() => {
    const map = mapRef.current
    if (!map || !map.getLayer('sat-layer')) return
    map.setLayoutProperty('sat-layer', 'visibility', sat ? 'visible' : 'none')
  }, [sat])
  useEffect(() => {
    const map = mapRef.current
    if (!map || !map.getLayer('rail-layer')) return
    map.setLayoutProperty('rail-layer', 'visibility', rail ? 'visible' : 'none')
  }, [rail])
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

  async function loadNearby(dest) {
    const id = ++reqId.current
    lastDest.current = dest
    setPlaces([])
    setPlacesError('')
    setPlacesLoading(true)
    const failed = await fetchPlaces(dest, (list) => {
      if (id === reqId.current) setPlaces(list)
    })
    if (id !== reqId.current) return
    setPlacesLoading(false)
    if (failed > 0) {
      setPlacesError(`${failed} category load aagala (free server busy). Retry pannu`)
    }
  }

  async function runRoute(modeKey, a, b, mids = []) {
    let list
    if (modeKey === 'ship') {
      list = await shipRoute(a, b)
    } else if (!mids.length) {
      list = await fetchRoutes(modeKey, a, b)
    } else {
      const all = [a, ...mids, b]
      const legs = await Promise.all(
        all.slice(0, -1).map((p, i) => fetchRoutes(modeKey, p, all[i + 1]))
      )
      const first = legs.map((l) => l[0])
      list = [
        {
          geometry: { type: 'LineString', coordinates: first.flatMap((r) => r.geometry.coordinates) },
          distance: first.reduce((s, r) => s + r.distance, 0),
          duration: first.reduce((s, r) => s + r.duration, 0),
          via: `${mids.length} stop${mids.length > 1 ? 's' : ''}`,
          steps: first.flatMap((r) => r.steps),
        },
      ]
    }
    if (modeKey === 'truck') {
      list = list.map((r) => ({ ...r, duration: r.duration * TRUCK_FACTOR }))
    }
    if (modeKey === 'train') {
      list = list.map((r) => ({ ...r, duration: r.distance / (TRAIN_KMPH / 3.6) }))
    }
    setRoutes(list)
    setSelected(0)
    setModeTimes((prev) => ({
      ...prev,
      [MODES[modeKey].key]: { distance: list[0].distance, duration: list[0].duration },
    }))
    const bounds = new maplibregl.LngLatBounds()
    list.forEach((r) => r.geometry.coordinates.forEach((c) => bounds.extend(c)))
    mapRef.current.fitBounds(bounds, { padding: { top: 80, bottom: 80, left: 360, right: 80 } })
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
    setRoutes([])
    setModeTimes({})
    setShowSteps(false)
    try {
      const map = mapRef.current
      if (!map.getSource('routes')) throw new Error('Map innum load aagala, 2 sec wait pannu')
      const a = startPt ? startPt.coords : await geocode(start)
      const b = endPt ? endPt.coords : await geocode(end)
      const mids = []
      for (const s of stops) {
        if (!s.text.trim()) continue
        mids.push(s.pt ? s.pt.coords : await geocode(s.text))
      }
      pts.current = { a, b, mids }
      drawMarkers(a, b, mids)

      setDestName(end)
      setFilter('all')
      setSaveMsg('')
      loadNearby(b)
loadWeather(b)
      await runRoute(mode, a, b, mids)
      if (!mids.length) loadTimes(mode, a, b)
    } catch (e) {
      setError(e.message)
    }
    setLoading(false)
  }

  async function pickMode(key) {
    const kind = (k) => (k === 'truck' || k === 'train' || k === 'ship' ? k : MODES[k].url)
    const sameRoute = kind(key) === kind(mode)
    setMode(key)
    if (key === 'car') setMileage(15)
    if (key === 'bike') setMileage(40)
    if (key === 'truck') setMileage(5)
    if (key === 'bus') setBusRate(2)
    if (key === 'ship') setBusRate(3)
    if (key === 'train') {
      setBusRate(0.6)
      setRail(true)
    }  
    if (pts.current && !sameRoute) {
      setLoading(true)
      setError('')
      setRoutes([])
      try {
        await runRoute(key, pts.current.a, pts.current.b, pts.current.mids)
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
function drawMarkers(a, b, mids) {
    const map = mapRef.current
    markersRef.current.forEach((m) => m.remove())
    markersRef.current = [
      new maplibregl.Marker({ color: '#16a34a' }).setLngLat(a).addTo(map),
      ...mids.map((c) => new maplibregl.Marker({ color: '#f59e0b', scale: 0.8 }).setLngLat(c).addTo(map)),
      new maplibregl.Marker({ color: '#dc2626' }).setLngLat(b).addTo(map),
    ]
  }

  async function loadShared(qs) {
    const parse = (s) => s.split(',').map(Number)
    const a = parse(qs.get('a'))
    const b = parse(qs.get('b'))
    const mids = qs.get('v') ? qs.get('v').split(';').map(parse) : []
    const m = MODES[qs.get('m')] ? qs.get('m') : 'car'
    const sn = qs.get('sn') || 'Start'
    const en = qs.get('en') || 'Destination'
    setStart(sn)
    setEnd(en)
    setStartPt({ coords: a })
    setEndPt({ coords: b })
    setMode(m)
    setStops(mids.map((c, i) => ({ text: `Stop ${i + 1}`, pt: { coords: c } })))
    pts.current = { a, b, mids }
    drawMarkers(a, b, mids)
    loadWeather(b)
    setDestName(en)
    setLoading(true)
    try {
      await runRoute(m, a, b, mids)
    } catch (e) {
      setError(e.message)
    }
    setLoading(false)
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
  function flyTo(p) {
    mapRef.current.flyTo({ center: [p.lng, p.lat], zoom: 14 })
  }
function menuPick(kind) {
    if (!menu) return
    const c = [menu.lng, menu.lat]
    const label = `${menu.lat.toFixed(4)}, ${menu.lng.toFixed(4)}`
    if (kind === 'from') {
      setStart(label)
      setStartPt({ coords: c })
    } else {
      setEnd(label)
      setEndPt({ coords: c })
    }
    setMenu(null)
  }
  const route = routes[selected]
  const km = route ? route.distance / 1000 : 0
  const fastest = routes.length
    ? routes.reduce((best, r, i) => (r.duration < routes[best].duration ? i : best), 0)
    : 0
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
  const visible = pick(places, filter).slice(0, 80)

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
    setRoutes([])
    setStart(t.startPlace)
    setEnd(t.endPlace)
    setStartPt(null)
    setEndPt(null)
    setStops([])
    if (MODES[t.travelMode]) pickMode(t.travelMode)
    setPeople(t.people)
    setDays(t.days)
    setSaveMsg('Trip load aagiduchu. Find Route click pannu')
  }
  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh' }}>
      <div ref={mapContainer} style={{ width: '100%', height: '100%' }} />
      <button
        onClick={() => setSat(!sat)}
        style={{ position: 'absolute', bottom: 40, right: 12, padding: '8px 12px', borderRadius: 8, border: 'none', background: 'white', boxShadow: '0 2px 8px rgba(0,0,0,0.3)', cursor: 'pointer', fontFamily: 'sans-serif' }}
      >
        {sat ? '🗺️ Map' : '🛰️ Satellite'}
      </button>
      <button
        onClick={() => setRail(!rail)}
        style={{ position: 'absolute', bottom: 82, right: 12, padding: '8px 12px', borderRadius: 8, border: 'none', background: rail ? '#fde68a' : 'white', boxShadow: '0 2px 8px rgba(0,0,0,0.3)', cursor: 'pointer', fontFamily: 'sans-serif' }}
      >
        🚆 Railway
      </button>
      {menu && (
        <div style={{ position: 'absolute', left: menu.x, top: menu.y, background: 'white', borderRadius: 8, boxShadow: '0 2px 10px rgba(0,0,0,0.35)', fontFamily: 'sans-serif', fontSize: 14, overflow: 'hidden', zIndex: 5 }}>
          <div onClick={() => menuPick('from')} style={{ padding: '8px 14px', cursor: 'pointer', borderBottom: '1px solid #eee' }}>
            🟢 Directions from here
          </div>
          <div onClick={() => menuPick('to')} style={{ padding: '8px 14px', cursor: 'pointer' }}>
            🔴 Directions to here
          </div>
        </div>
      )}
      <div style={{ position: 'absolute', top: 12, left: 12, width: 310, maxHeight: 'calc(100vh - 24px)', overflowY: 'auto', boxSizing: 'border-box', background: 'white', padding: 12, borderRadius: 10, boxShadow: '0 2px 10px rgba(0,0,0,0.3)', fontFamily: 'sans-serif', fontSize: 14 }}>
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
          {Object.entries(MODES).map(([key, m]) => {
            const t = modeTimes[m.key]
           const approx = ['bike', 'bus', 'truck', 'train', 'ship'].includes(key) ? '~' : ''
            return (
              <button
                key={key}
                onClick={() => pickMode(key)}
                style={{ flex: '1 0 22%', padding: '6px 2px', borderRadius: 8, border: '1px solid #2563eb', cursor: 'pointer', background: mode === key ? '#2563eb' : 'white', color: mode === key ? 'white' : '#2563eb', lineHeight: 1.3 }}
              >
                <div style={{ fontSize: 16 }}>{m.icon}</div>
                <div style={{ fontSize: 11 }}>{t ? approx + formatShort(t.duration) : '-'}</div>
                <div style={{ fontSize: 10, opacity: 0.85 }}>{m.label}</div>
              </button>
            )
          })}
        </div>

        <button onClick={findRoute} disabled={loading} style={{ width: '100%', padding: 10, borderRadius: 6, border: 'none', background: '#16a34a', color: 'white', cursor: 'pointer' }}>
          {loading ? 'Thedudhu...' : 'Find Route'}
        </button>
        {error && <p style={{ color: '#dc2626', margin: '8px 0 0' }}>{error}</p>}

        {route && (
          <div style={{ marginTop: 10, borderTop: '1px solid #ddd', paddingTop: 8 }}>
            {routes.map((r, i) => (
              <div
                key={i}
                onClick={() => setSelected(i)}
                style={{ padding: 8, borderRadius: 8, marginBottom: 6, cursor: 'pointer', border: i === selected ? '2px solid #2563eb' : '1px solid #e2e8f0', background: i === selected ? '#eff6ff' : 'white' }}
              >
                <b>{formatShort(r.duration)}</b> • {formatDist(r.distance)}
                {i === fastest && (
                  <span style={{ marginLeft: 6, fontSize: 11, background: '#dcfce7', color: '#166534', padding: '1px 6px', borderRadius: 10 }}>
                    Fastest
                  </span>
                )}
                {r.via && <div style={{ fontSize: 12, color: '#64748b' }}>via {r.via}</div>}
              </div>
            ))}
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
            <p style={{ fontSize: 11, color: '#64748b', margin: '4px 0' }}>
              Time = traffic illama free-flow estimate. Ghat road, stops, traffic serkkala. Bike and Bus car road vechi
              approx.
            </p>
            {pts.current && (
              <div>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&origin=${pts.current.a[1]},${pts.current.a[0]}&destination=${pts.current.b[1]},${pts.current.b[0]}&travelmode=${MODES[mode].g}${
                    pts.current.mids && pts.current.mids.length
                      ? '&waypoints=' + pts.current.mids.map((m) => m[1] + ',' + m[0]).join('|')
                      : ''
                  }`}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: 13 }}
                >
                  Google Maps-la compare pannu ↗
                </a>
                <button
                  onClick={shareLink}
                  style={{ display: 'block', width: '100%', marginTop: 6, padding: 8, borderRadius: 6, border: '1px solid #2563eb', background: 'white', color: '#2563eb', cursor: 'pointer' }}
                >
                  🔗 Share link copy pannu
                </button>
              </div>
            )}
            <div style={{ marginTop: 8 }}>
              <button onClick={() => setShowSteps(!showSteps)} style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #94a3b8', background: 'white', cursor: 'pointer' }}>
                {showSteps ? 'Hide' : 'Show'} directions ({route.steps.length} steps)
              </button>
              {showSteps && (
                <div style={{ maxHeight: 220, overflowY: 'auto', marginTop: 6 }}>
                  {route.steps.map((s, i) => (
                    <div key={i} style={{ padding: '6px 0', borderBottom: '1px solid #eee' }}>
                      {i + 1}. {s.text}
                      <div style={{ fontSize: 12, color: '#64748b' }}>{formatDist(s.distance)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div style={{ borderTop: '1px solid #ddd', marginTop: 10, paddingTop: 8 }}>
              <b>Near {destName}</b>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, margin: '6px 0' }}>
                {['all', ...Object.keys(CATS)].map((k) => (
                  <button key={k} onClick={() => setFilter(k)} style={{ padding: '4px 8px', borderRadius: 14, border: '1px solid #64748b', cursor: 'pointer', fontSize: 12, background: filter === k ? '#334155' : 'white', color: filter === k ? 'white' : '#334155' }}>
                    {k === 'all' ? 'All' : CATS[k].label} ({k === 'all' ? places.length : places.filter((p) => p.cat === k).length})
                  </button>
                ))}
              </div>
              {placesLoading && (
                <p style={{ margin: '6px 0', color: '#475569' }}>
                  {places.length ? 'Innum load aagudhu...' : 'Places thedudhu...'}
                </p>
              )}
              {placesError && (
                <p style={{ color: '#dc2626', margin: '6px 0' }}>
                  {placesError}{' '}
                  <button onClick={() => lastDest.current && loadNearby(lastDest.current)} style={{ padding: '2px 8px', borderRadius: 6, border: '1px solid #dc2626', background: 'white', color: '#dc2626', cursor: 'pointer' }}>
                    Retry
                  </button>
                </p>
              )}
              {!placesLoading && !placesError && places.length === 0 && (
                <p style={{ margin: '6px 0', color: '#64748b' }}>Indha area-la OpenStreetMap-la places kedaikkala</p>
              )}
              <div style={{ maxHeight: 240, overflowY: 'auto' }}>
                {visible.map((p) => (
                  <div key={p.id + p.cat} onClick={() => flyTo(p)} style={{ display: 'flex', gap: 6, padding: '6px 0', borderBottom: '1px solid #eee', cursor: 'pointer' }}>
                    <span style={{ width: 10, height: 10, borderRadius: '50%', background: CATS[p.cat].color, marginTop: 4, flexShrink: 0 }} />
                    <div style={{ flex: 1 }}>
                      <div>{p.name}</div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>
                        {p.sub ? `${p.sub} • ` : ''}{p.km.toFixed(1)} km{p.phone ? ` • ${p.phone}` : ''}
                      </div>
                      <div style={{ fontSize: 12 }}>
                        <a href={`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                          Google Maps
                        </a>
                        {p.website && (
                          <>
                            {' • '}
                            <a href={p.website} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                              Website
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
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