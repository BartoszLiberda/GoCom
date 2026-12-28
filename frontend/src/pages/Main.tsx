import { useEffect, useState } from "react"
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/app-sidebar"
import { Outlet } from "react-router-dom"
import { WebSocketProvider, useWebSocket } from "@/context/WebSocketContext"
import { IconLoader2 } from "@tabler/icons-react"

function ConnectionStatusBanner() {
    const { status } = useWebSocket()
    const [visible, setVisible] = useState(false)

    useEffect(() => {
        if (status === "connected") {
            const timer = window.setTimeout(() => setVisible(false), 0)
            return () => window.clearTimeout(timer)
        }

        if (status === "disconnected") {
            const timer = window.setTimeout(() => setVisible(true), 0)
            return () => window.clearTimeout(timer)
        }

        const timer = window.setTimeout(() => setVisible(true), 400)
        return () => window.clearTimeout(timer)
    }, [status])

    if (!visible) return null

    return (
        <div
            role="status"
            aria-live="polite"
            className="shrink-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium bg-amber-500/15 text-amber-200 border-b border-amber-500/30"
        >
            <IconLoader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            <span>
                {status === "disconnected"
                    ? "Connection lost. Reconnecting..."
                    : "Reconnecting..."}
            </span>
        </div>
    )
}

export default function Main() {
    return (
        <WebSocketProvider>
            <SidebarProvider>
                <div className="flex h-screen w-full bg-background overflow-hidden">

                    <AppSidebar />

                    <main className="flex-1 flex flex-col h-full min-w-0">
                        <ConnectionStatusBanner />

                        <div className="flex-1 min-h-0 flex flex-col relative">
                            <div className="md:hidden p-4 border-b absolute top-0 left-0 z-10">
                                <SidebarTrigger />
                            </div>

                            <Outlet />
                        </div>
                    </main>

                </div>
            </SidebarProvider>
        </WebSocketProvider>
    )
}
