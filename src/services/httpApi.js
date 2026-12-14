async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      ...options,
      credentials: 'include',
      headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) },
    });
  } catch {
    throw new Error('Unable to reach the Cribly backend. Check that the API is running.');
  }
  const type = response.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await response.json() : null;
  if (!response.ok) throw new Error(data?.message || `Request failed (${response.status}).`);
  return data;
}
export function apiGet(path) { return request(path); }
export function apiPost(path, body) { return request(path, { method: 'POST', body: JSON.stringify(body) }); }
export function apiDelete(path, body) { return request(path, { method: 'DELETE', body: JSON.stringify(body) }); }
