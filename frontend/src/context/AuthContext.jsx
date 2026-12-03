import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { authService } from '../services/authService'

const AuthContext = createContext()

const normalizeUser = (user) => {
  if (!user) return null
  return {
    id: user.id || user._id,
    fullName: user.fullName || user.name || '',
    name: user.fullName || user.name || '',
    username: user.username || '',
    email: user.email || '',
    phone: user.phone || '',
    role: user.role || 'user',
    avatar: user.avatar || '',
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  }
}

export const useAuth = () => useContext(AuthContext)

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(localStorage.getItem('token'))
  const [loading, setLoading] = useState(true)

  const persistSession = useCallback((nextToken, nextUser) => {
    localStorage.setItem('token', nextToken)
    setToken(nextToken)
    setUser(normalizeUser(nextUser))
  }, [])

  const clearSession = useCallback(() => {
    localStorage.removeItem('token')
    setToken(null)
    setUser(null)
  }, [])

  const loadCurrentUser = useCallback(async () => {
    const storedToken = localStorage.getItem('token')

    if (!storedToken) {
      clearSession()
      setLoading(false)
      return
    }

    try {
      const response = await authService.getProfile()
      setToken(storedToken)
      setUser(normalizeUser(response.data.data))
    } catch (error) {
      clearSession()
    } finally {
      setLoading(false)
    }
  }, [clearSession])

  useEffect(() => {
    loadCurrentUser()
  }, [loadCurrentUser])

  const login = async (credentials) => {
    const response = await authService.login(credentials)
    persistSession(response.data.token, response.data.user)
    return response.data.user
  }

  const register = async (data) => {
    const payload = {
      fullName: data.fullName,
      username: data.username,
      email: data.email,
      phone: data.phone,
      password: data.password,
      confirmPassword: data.confirmPassword
    }

    const response = await authService.register(payload)
    if (response.data?.token && response.data?.user) {
      persistSession(response.data.token, response.data.user)
    }
    return response.data
  }

  const logout = async () => {
    try {
      await authService.logout()
    } catch (error) {
      // Ignore logout API failure and clear client session anyway
    } finally {
      clearSession()
    }
  }

  const updateProfile = async (data) => {
    const response = await authService.updateProfile(data)
    setUser(normalizeUser(response.data.data))
    return response.data.data
  }

  const changePassword = async (data) => {
    const response = await authService.changePassword(data)
    if (response.data?.token && response.data?.user) {
      persistSession(response.data.token, response.data.user)
    }
    return response.data
  }

  const value = {
    user,
    token,
    loading,
    login,
    register,
    logout,
    updateProfile,
    changePassword,
    refreshProfile: loadCurrentUser
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
