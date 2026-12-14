const base = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  "http://localhost:5001/api"
).replace(/\/$/, "");

const sessionKey = 'postpilot.demo.session';
export const getToken = () => sessionStorage.getItem(sessionKey);
export const saveToken = token => sessionStorage.setItem(sessionKey, token);
export function clearToken() {
  sessionStorage.removeItem(sessionKey);
  window.dispatchEvent(new Event('postpilot-signed-out'));
}

export async function api(path, { method = "GET", body, signal } = {}) {
  const token = (path === '/auth/login' || path === '/auth/demo') ? null : getToken();
  let response;
  try {
    response = await fetch(base + path, {
      method,
      signal,
      cache: "no-store",
      redirect: 'error',
      credentials: 'omit',
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { Authorization: 'Bearer ' + token }),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(
      "Cannot reach the backend. Check your connection and the API address.",
    );
  }
  const data = await response.json().catch(() => null);
  if (response.status === 401 && token && token === getToken()) clearToken();
  if (!response.ok || data === null) {
    const fields = Array.isArray(data?.fields)
      ? ": " + data.fields.join(", ")
      : "";
    throw Object.assign(
      new Error(
        (data?.error || "Unexpected API response (" + response.status + ")") +
          fields,
      ),
      { status: response.status },
    );
  }
  return data;
}

export function query(path, filters) {
  return (
    path +
    "?" +
    new URLSearchParams(
      Object.entries(filters).filter(([, v]) => v !== ""),
    ).toString()
  );
}
