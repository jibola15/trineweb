export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

/** Calls /api/admin. A 401 outside the sign-in form sends the user back to it. */
export async function api(method, path, body) {
  let res;
  try {
    res = await fetch(`/api/admin${path}`, {
      method, credentials: "same-origin",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new ApiError("Cannot reach the server. Check your connection and try again.", 0); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== "/login") window.dispatchEvent(new Event("signed-out"));
    throw new ApiError(data.error || "Something went wrong. Please try again.", res.status);
  }
  return data;
}
