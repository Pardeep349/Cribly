import { apiGet, apiPost } from './httpApi';

export async function loginUser({ username, password }) {
  const data = await apiPost('/api/auth/login', {
    username: username.trim().toLowerCase(),
    password,
  });
  if (!data?.user) throw new Error('The authentication server returned an invalid response.');
  return data.user;
}

export async function registerUser({ full_name, username, password }) {
  const data = await apiPost('/api/auth/register', {
    full_name: full_name.trim(),
    username: username.trim().toLowerCase(),
    password,
  });
  if (!data?.user) throw new Error('The authentication server returned an invalid response.');
  return data.user;
}

export async function getCurrentUser() {
  const data = await apiGet('/api/auth/me');
  return data?.user || null;
}

export function logoutUser() {
  return apiPost('/api/auth/logout', {});
}
