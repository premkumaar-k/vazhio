import { useState } from 'react'
import Login from './Login.jsx'
import Planner from './Planner.jsx'

function loadUser() {
  try {
    return JSON.parse(localStorage.getItem('vazhio_user') || 'null')
  } catch (e) {
    return null
  }
}

export default function App() {
  const [user, setUser] = useState(loadUser)

  function handleLogin(u) {
    try {
      localStorage.setItem('vazhio_user', JSON.stringify(u))
    } catch (e) {
      // storage illana ignore pannu
    }
    setUser(u)
  }

  function handleLogout() {
    try {
      localStorage.removeItem('vazhio_user')
    } catch (e) {
      // storage illana ignore pannu
    }
    setUser(null)
  }

  if (!user) return <Login onLogin={handleLogin} />
  return <Planner token={user.token} user={user} onLogout={handleLogout} />
}