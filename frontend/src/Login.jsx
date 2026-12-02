import { useState } from 'react'

const AUTH = (import.meta.env.VITE_API_URL || 'http://localhost:8080') + '/api/auth'

export default function Login({ onLogin }) {
  const [isRegister, setIsRegister] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await fetch(`${AUTH}/${isRegister ? 'register' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Edho thappu aagiduchu')
      onLogin({ token: data.token, name: data.name, email: data.email })
    } catch (err) {
      setError(err instanceof TypeError ? 'Backend run aagala (localhost:8080)' : err.message)
    }
    setLoading(false)
  }

  const input = { padding: 10, borderRadius: 6, border: '1px solid #ccc', width: '100%', boxSizing: 'border-box', marginBottom: 10 }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#eef2f7', fontFamily: 'sans-serif' }}>
      <form onSubmit={submit} style={{ width: 320, background: 'white', padding: 24, borderRadius: 12, boxShadow: '0 2px 12px rgba(0,0,0,0.15)' }}>
        <h2 style={{ margin: '0 0 4px' }}>Vazhio</h2>
        <p style={{ margin: '0 0 16px', color: '#64748b' }}>
          {isRegister ? 'Pudhu account create pannu' : 'Login pannu'}
        </p>
        {isRegister && (
          <input style={input} placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        )}
        <input style={input} type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input style={input} type="password" placeholder="Password (6+ characters)" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p style={{ color: '#dc2626', margin: '0 0 10px' }}>{error}</p>}
        <button type="submit" disabled={loading} style={{ width: '100%', padding: 10, borderRadius: 6, border: 'none', background: '#2563eb', color: 'white', cursor: 'pointer' }}>
          {loading ? 'Wait pannu...' : isRegister ? 'Sign Up' : 'Login'}
        </button>
        <p
          onClick={() => { setIsRegister(!isRegister); setError('') }}
          style={{ textAlign: 'center', color: '#2563eb', cursor: 'pointer', marginBottom: 0 }}
        >
          {isRegister ? 'Already account irukka? Login' : 'Account illaya? Sign Up'}
        </p>
      </form>
    </div>
  )
}