import axios from 'axios'

export const TOKEN_KEY = 'mo_token'
export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) } catch { return null } }
export const setToken = (t) => { try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY) } catch { /* noop */ } }

const api = axios.create({ baseURL: '/api/v1', timeout: 30000 })

api.interceptors.request.use((cfg) => {
  const t = getToken()
  if (t) cfg.headers.Authorization = `Bearer ${t}`
  return cfg
})

api.interceptors.response.use(
  (r) => r,
  (err) => {
    const url = err.config?.url || ''
    if (err.response?.status === 401 && !url.includes('/auth/login')) {
      setToken(null)
      if (!window.location.pathname.startsWith('/login')) window.location.assign('/login')
    }
    return Promise.reject(err)
  },
)

export default api
export const get = (url, params) => api.get(url, { params }).then((r) => r.data)
export const post = (url, body, cfg) => api.post(url, body ?? {}, cfg).then((r) => r.data)
export const patch = (url, body) => api.patch(url, body ?? {}).then((r) => r.data)
export const put = (url, body) => api.put(url, body ?? {}).then((r) => r.data)
export const del = (url) => api.delete(url).then((r) => r.data)
