import { useEffect, useRef, useState } from 'react'

async function searchPlaces(q, signal) {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=en&lat=20.6&lon=78.9&bbox=68,6,98,36`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error('search failed')
  const data = await res.json()
  const seen = new Set()
  const out = []
  for (const f of data.features || []) {
    const p = f.properties || {}
    if (p.countrycode && p.countrycode !== 'IN') continue
    const parts = [p.name, p.district || p.city, p.state].filter(Boolean)
    const label = parts.filter((x, i) => parts.indexOf(x) === i).join(', ')
    if (!label || seen.has(label)) continue
    seen.add(label)
    out.push({ id: label + f.geometry.coordinates.join(','), label, coords: f.geometry.coordinates })
  }
  return out
}

export default function PlaceInput({ value, onChange, onPick, placeholder }) {
  const [items, setItems] = useState([])
  const [open, setOpen] = useState(false)
  const timer = useRef(null)
  const ctrl = useRef(null)

  useEffect(() => {
    return () => {
      clearTimeout(timer.current)
      if (ctrl.current) ctrl.current.abort()
    }
  }, [])

  function handleChange(e) {
    const v = e.target.value
    onChange(v)
    clearTimeout(timer.current)
    if (v.trim().length < 3) {
      setItems([])
      setOpen(false)
      return
    }
    timer.current = setTimeout(async () => {
      if (ctrl.current) ctrl.current.abort()
      ctrl.current = new AbortController()
      try {
        const list = await searchPlaces(v.trim(), ctrl.current.signal)
        setItems(list)
        setOpen(list.length > 0)
      } catch (err) {
        // abort or network error, ignore
      }
    }, 350)
  }

  return (
    <div style={{ position: 'relative', marginBottom: 8 }}>
      <input
        value={value}
        placeholder={placeholder}
        onChange={handleChange}
        onFocus={() => items.length > 0 && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        style={{ padding: 8, borderRadius: 6, border: '1px solid #ccc', width: '100%', boxSizing: 'border-box' }}
      />
      {open && (
        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 20, background: 'white', border: '1px solid #cbd5e1', borderRadius: 6, boxShadow: '0 4px 12px rgba(0,0,0,0.2)', maxHeight: 220, overflowY: 'auto' }}>
          {items.map((it) => (
            <div
              key={it.id}
              onMouseDown={(e) => {
                e.preventDefault()
                onPick(it)
                setOpen(false)
              }}
              style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9' }}
            >
              📍 {it.label}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}