const API_BASE = import.meta.env.VITE_API_BASE || '/api'

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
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

  if (response.status === 204) {
    return null
  }

  return response.json()
}

export const api = {
  listPatterns() {
    return request('/patterns')
  },
  getPattern(id) {
    return request(`/patterns/${id}`)
  },
  createPattern(payload) {
    return request('/patterns', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  },
  updatePattern(id, payload) {
    return request(`/patterns/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    })
  },
  deletePattern(id) {
    return request(`/patterns/${id}`, {
      method: 'DELETE',
    })
  },
}
