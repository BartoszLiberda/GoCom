import React, { createContext, useCallback, useContext, useEffect, useRef } from "react"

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
    created_at: string
    sender: {
        id: number
        username: string
        avatar_url: string | null
    }
}

export type WSEvent =
    | { type: "MESSAGE_CREATE"; data: Message }
    | { type: "CHANNEL_CREATE"; data: Channel }
    | { type: "CHANNEL_UPDATE"; data: Channel }
    | { type: "CHANNEL_DELETE"; data: { id: number } }
    | { type: "CATEGORY_CREATE"; data: Category }
    | { type: "CATEGORY_UPDATE"; data: { id: number; name: string } }
    | { type: "CATEGORY_DELETE"; data: { id: number } }

type Listener = (event: WSEvent) => void

interface WebSocketContextType {
    subscribe: (listener: Listener) => () => void
}

const WebSocketContext = createContext<WebSocketContextType | null>(null)

export const WebSocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const listenersRef = useRef<Set<Listener>>(new Set())

    const subscribe = useCallback((listener: Listener) => {
        listenersRef.current.add(listener)
        return () => {
            listenersRef.current.delete(listener)
        }
    }, [])

    useEffect(() => {
        const token = localStorage.getItem("auth_token")
        if (!token) return

        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:"
        const ws = new WebSocket(`${protocol}//localhost:8080/api/ws?token=${token}`)

        ws.onmessage = (e) => {
            const event: WSEvent = JSON.parse(e.data)
            listenersRef.current.forEach((listener) => listener(event))
        }

        ws.onerror = (error) => {
            console.error("WebSocket error:", error)
        }

        return () => {
            ws.close()
        }
    }, [])

    return (
        <WebSocketContext.Provider value={{ subscribe }}>
            {children}
        </WebSocketContext.Provider>
    )
}

export const useWebSocket = () => {
    const context = useContext(WebSocketContext)
    if (!context) throw new Error("useWebSocket must be used within a WebSocketProvider")
    return context
}