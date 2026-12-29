import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { useAuth } from "@/context/AuthContext"
import { API_BASE_URL } from "@/lib/api"

export interface Channel {
    id: number
    category_id: number | null
    name: string
    type: string
}

export interface Category {
    id: number
    name: string
    channels: Channel[]
}

export interface Message {
    id: number
    channel_id: number
    content: string
    is_edited: boolean
    created_at: string
    updated_at: string
    sender: {
        id: number
        username: string
        avatar_url: string | null
    }
}

export type WSEvent =
    | { type: "MESSAGE_CREATE"; data: Message }
    | { type: "MESSAGE_UPDATE"; data: Message }
    | { type: "MESSAGE_DELETE"; data: { id: number; channel_id: number } }
    | { type: "CHANNEL_CREATE"; data: Channel }
    | { type: "CHANNEL_UPDATE"; data: Channel }
    | { type: "CHANNEL_DELETE"; data: { id: number } }
    | { type: "CATEGORY_CREATE"; data: Category }
    | { type: "CATEGORY_UPDATE"; data: { id: number; name: string } }
    | { type: "CATEGORY_DELETE"; data: { id: number } }
    | { type: "SERVER_UPDATE"; data: { server_name: string } }

export type ConnectionStatus = "connecting" | "connected" | "disconnected"

type Listener = (event: WSEvent) => void

interface WebSocketContextType {
    status: ConnectionStatus
    subscribe: (listener: Listener) => () => void
}

const INITIAL_RECONNECT_DELAY_MS = 1000
const MAX_RECONNECT_DELAY_MS = 30000

const WebSocketContext = createContext<WebSocketContextType | null>(null)

function buildWebSocketUrl(token: string): string {
    const wsEnv = import.meta.env.VITE_WS_URL?.trim()
    if (wsEnv) {
        const url = new URL(wsEnv, window.location.href)
        if (url.protocol === "http:") {
            url.protocol = "ws:"
        } else if (url.protocol === "https:") {
            url.protocol = "wss:"
        }
        if (url.pathname === "" || url.pathname === "/") {
            url.pathname = "/api/ws"
        }
        url.searchParams.set("token", token)
        return url.toString()
    }

    const apiEnv = import.meta.env.VITE_API_URL?.trim()
    const base = apiEnv || API_BASE_URL
    const url = new URL(base, window.location.origin)
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:"

    const trimmedPath = url.pathname.replace(/\/+$/, "")
    if (trimmedPath.endsWith("/ws")) {
        url.pathname = trimmedPath
    } else if (trimmedPath === "") {
        url.pathname = "/api/ws"
    } else {
        url.pathname = `${trimmedPath}/ws`
    }

    url.searchParams.set("token", token)
    return url.toString()
}

export const WebSocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { isAuthenticated } = useAuth()
    const [socketStatus, setSocketStatus] = useState<ConnectionStatus>("connecting")
    const listenersRef = useRef<Set<Listener>>(new Set())

    const subscribe = useCallback((listener: Listener) => {
        listenersRef.current.add(listener)
        return () => {
            listenersRef.current.delete(listener)
        }
    }, [])

    useEffect(() => {
        if (!isAuthenticated) {
            return
        }

        let isDisposed = false
        let activeSocket: WebSocket | null = null
        let reconnectTimer: number | null = null
        let retryAttempt = 0

        const clearReconnectTimer = () => {
            if (reconnectTimer !== null) {
                window.clearTimeout(reconnectTimer)
                reconnectTimer = null
            }
        }

        const scheduleReconnect = () => {
            if (isDisposed || !localStorage.getItem("auth_token")) {
                return
            }

            const delay = Math.min(
                INITIAL_RECONNECT_DELAY_MS * 2 ** retryAttempt,
                MAX_RECONNECT_DELAY_MS
            )
            retryAttempt += 1

            clearReconnectTimer()
            reconnectTimer = window.setTimeout(() => {
                reconnectTimer = null
                setSocketStatus("connecting")
                connect()
            }, delay)
        }

        const connect = () => {
            if (isDisposed) return

            const token = localStorage.getItem("auth_token")
            if (!token) {
                setSocketStatus("disconnected")
                return
            }

            let ws: WebSocket
            try {
                ws = new WebSocket(buildWebSocketUrl(token))
            } catch (error) {
                console.error("Failed to create WebSocket connection:", error)
                setSocketStatus("disconnected")
                scheduleReconnect()
                return
            }

            activeSocket = ws

            ws.onopen = () => {
                if (isDisposed || activeSocket !== ws) return
                retryAttempt = 0
                setSocketStatus("connected")
            }

            ws.onmessage = (e) => {
                if (isDisposed || activeSocket !== ws) return
                if (typeof e.data !== "string") return

                let parsed: unknown
                try {
                    parsed = JSON.parse(e.data)
                } catch (error) {
                    console.error("Failed to parse WebSocket message:", error)
                    return
                }

                if (
                    typeof parsed !== "object" ||
                    parsed === null ||
                    typeof (parsed as { type?: unknown }).type !== "string"
                ) {
                    console.warn("Ignoring malformed WebSocket event:", parsed)
                    return
                }

                const event = parsed as WSEvent
                listenersRef.current.forEach((listener) => {
                    try {
                        listener(event)
                    } catch (error) {
                        console.error("WebSocket listener error:", error)
                    }
                })
            }

            ws.onerror = (error) => {
                if (isDisposed || activeSocket !== ws) return
                console.error("WebSocket error:", error)
            }

            ws.onclose = () => {
                if (isDisposed || activeSocket !== ws) return
                activeSocket = null
                setSocketStatus("disconnected")
                scheduleReconnect()
            }
        }

        connect()

        return () => {
            isDisposed = true
            clearReconnectTimer()

            if (activeSocket) {
                activeSocket.onopen = null
                activeSocket.onmessage = null
                activeSocket.onerror = null
                activeSocket.onclose = null
                activeSocket.close()
                activeSocket = null
            }
            setSocketStatus("connecting")
        }
    }, [isAuthenticated])

    const status: ConnectionStatus = isAuthenticated ? socketStatus : "disconnected"

    const value = useMemo(
        () => ({ status, subscribe }),
        [status, subscribe]
    )

    return (
        <WebSocketContext.Provider value={value}>
            {children}
        </WebSocketContext.Provider>
    )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useWebSocket = () => {
    const context = useContext(WebSocketContext)
    if (!context) throw new Error("useWebSocket must be used within a WebSocketProvider")
    return context
}
