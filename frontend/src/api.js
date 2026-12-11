const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')

async function apiRequest(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  })

  if (!res.ok) {
    let detail = `Request failed (${res.status})`
    try {
      const errData = await res.json()
      if (typeof errData.detail === 'string') {
        detail = errData.detail
      } else if (Array.isArray(errData.detail)) {
        detail = errData.detail.map((d) => d.msg).join(', ')
      }
    } catch {
      // ignore JSON parse failure
    }
    throw new Error(detail)
  }

  return res.json()
}

export function fetchHealth() {
  return apiRequest('/api/health')
}

export function demoLogin(payload) {
  return apiRequest('/api/auth/demo-login', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function fetchHubs() {
  return apiRequest('/api/hubs')
}

export function fetchLocalities() {
  return apiRequest('/api/localities')
}

export function searchPlaces(query, lat = null, lon = null, limit = 6) {
  const params = new URLSearchParams({ q: query, limit: String(limit) })
  if (typeof lat === 'number' && typeof lon === 'number') {
    params.set('lat', String(lat))
    params.set('lon', String(lon))
  }
  return apiRequest(`/api/places/search?${params.toString()}`)
}

export function reverseGeocode(lat, lon) {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
  })
  return apiRequest(`/api/places/reverse?${params.toString()}`)
}

export function fetchRequests(hubId) {
  const qs = hubId ? `?hub_id=${encodeURIComponent(hubId)}` : ''
  return apiRequest(`/api/requests${qs}`)
}

export function createRideRequest(payload, token) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {}
  return apiRequest('/api/requests', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
}

export function findMatches(requestId) {
  return apiRequest(`/api/requests/${encodeURIComponent(requestId)}/find-matches`, {
    method: 'POST',
  })
}

export function fetchPrivateOptions(requestId) {
  return apiRequest(`/api/requests/${encodeURIComponent(requestId)}/private-options`)
}

export function confirmPrivateRide(requestId, optionId) {
  return apiRequest(`/api/requests/${encodeURIComponent(requestId)}/confirm-private`, {
    method: 'POST',
    body: JSON.stringify({ option_id: optionId || null }),
  })
}

export const INDIAN_PLATE_REGEX = /^[A-Z]{2}[\s-]?[0-9]{2}[\s-]?[A-Z]{1,2}[\s-]?[0-9]{4}$/

export function verifyMeetupPin(groupId, pin) {
  return apiRequest(`/api/matches/${encodeURIComponent(groupId)}/verify-pin`, {
    method: 'POST',
    body: JSON.stringify({ pin }),
  })
}

export function logGroupVehicle(groupId, payload, token) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {}
  return apiRequest(`/api/matches/${encodeURIComponent(groupId)}/vehicle`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
}

export function logPrivateVehicle(requestId, payload, token) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {}
  return apiRequest(`/api/requests/${encodeURIComponent(requestId)}/vehicle`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
}

export function joinMatchGroup(groupId, payload, token) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {}
  return apiRequest(`/api/matches/${encodeURIComponent(groupId)}/join`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })
}

export function getMatchGroup(groupId) {
  return apiRequest(`/api/matches/${encodeURIComponent(groupId)}`)
}

export function getLobbyWebSocketUrl(groupId, userId, name) {
  const wsBase = API_BASE.replace(/^http/i, 'ws')
  const params = new URLSearchParams({
    user_id: userId || 'guest',
    name: name || 'Traveller',
  })
  return `${wsBase}/ws/lobby/${encodeURIComponent(groupId)}?${params.toString()}`
}

export function normalizeLocalityName(name = '') {
  return name
    .toLowerCase()
    .replace(/[/\-,.|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function dedupeRouteStops(stops = []) {
  const out = []
  for (const stop of stops) {
    const norm = normalizeLocalityName(stop)
    if (!norm) continue
    if (out.length > 0 && normalizeLocalityName(out[out.length - 1]) === norm) {
      continue
    }
    out.push(stop)
  }
  return out
}

export function maskPhone(phone = '') {
  const digits = phone.replace(/\s+/g, '')
  if (digits.length <= 6) return digits
  return `${digits.slice(0, 5)}••••${digits.slice(-3)}`
}

export function formatTimeIST(isoString) {
  if (!isoString) return ''
  try {
    return new Date(isoString).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
  } catch {
    return isoString
  }
}
