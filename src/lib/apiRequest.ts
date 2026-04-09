export async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body && typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json")
  }
  const res = await fetch(`/api${path}`, { ...init, headers })
  const text = await res.text()
  if (!res.ok) {
    throw new Error(text || res.statusText)
  }
  return (text ? JSON.parse(text) : null) as T
}
