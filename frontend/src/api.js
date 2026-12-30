const apiBase = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
const tokenKey = "ad-copy-panel.session";

export function sessionToken() {
  return sessionStorage.getItem(tokenKey);
}

export function setSession(token) {
  if (token) sessionStorage.setItem(tokenKey, token);
  else sessionStorage.removeItem(tokenKey);
}

export async function request(path, { method = "GET", body } = {}) {
  const token = sessionToken();
  const headers = {
    ...(token && { Authorization: `Bearer ${token}` }),
    ...(body !== undefined && { "Content-Type": "application/json" }),
  };
  const response = await fetch(apiBase + path, {
    method, headers,
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const { detail } = await response.json().catch(() => ({}));
    const error = new Error(typeof detail === "string" ? detail : `Request failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return response;
}

export async function json(path, options) {
  return (await request(path, options)).json();
}
