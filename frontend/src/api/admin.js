import { get, post, patch, del } from './client'
export const listApiKeys = () => get('/api-keys')
export const createApiKey = (name) => post('/api-keys', { name })
export const revokeApiKey = (id) => del(`/api-keys/${id}`)
export const listUsers = () => get('/users')
export const createUser = (b) => post('/users', b)
export const updateUser = (id, b) => patch(`/users/${id}`, b)
export const systemHealth = () => get('/system/health')
