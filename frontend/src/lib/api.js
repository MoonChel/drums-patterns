const API_BASE = import.meta.env.VITE_API_BASE || '/api'

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  })

  if (!response.ok) {
    const fallback = `Request failed with status ${response.status}`
    let message = fallback
    try {
      const body = await response.json()
      message = body.detail || fallback
    } catch {
      message = fallback
    }
    throw new Error(message)
  }

  if (response.status === 204) return null
  return response.json()
}

export const api = {
  getLibrary() {
    return request('/library')
  },
  listPatterns() {
    return request('/patterns')
  },
  createFolder(path) {
    return request(`/folders/${path}`, { method: 'POST' })
  },
  deleteFolder(path) {
    return request(`/folders/${path}`, { method: 'DELETE' })
  },
  moveFolder(path, newPath) {
    return request(`/folders/${path}`, { method: 'PATCH', body: JSON.stringify({ new_path: newPath }) })
  },
  addFavorite(path) {
    return request(`/favorites/${path}`, { method: 'POST' })
  },
  removeFavorite(path) {
    return request(`/favorites/${path}`, { method: 'DELETE' })
  },
  getPattern(path) {
    return request(`/patterns/${path}`)
  },
  createPattern(path, payload) {
    return request(`/patterns/${path}`, { method: 'POST', body: JSON.stringify(payload) })
  },
  updatePattern(path, payload) {
    return request(`/patterns/${path}`, { method: 'PUT', body: JSON.stringify(payload) })
  },
  deletePattern(path) {
    return request(`/patterns/${path}`, { method: 'DELETE' })
  },
  movePattern(path, newPath) {
    return request(`/patterns/${path}/move`, { method: 'POST', body: JSON.stringify({ new_path: newPath }) })
  },
}
