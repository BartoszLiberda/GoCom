export const API_BASE_URL =
    import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, "") ||
    (import.meta.env.DEV ? "http://localhost:8080/api" : "/api")

export async function apiFetch(endpoint: string, options: RequestInit = {}) {
    const token = localStorage.getItem("auth_token")
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'Authorization' : `Bearer ${token}` } : {}),
            ...options.headers,
        }
    })

    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || 'An unexpected error has occurred')
    }

    return response.json()
}