import { useEffect, useLayoutEffect, useState, useRef } from "react"
import { useParams } from "react-router-dom"
import { apiFetch } from "@/lib/api"
import { IconHash, IconVolume } from "@tabler/icons-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { useWebSocket, type Channel, type Message } from "@/context/WebSocketContext"

export function ChannelView() {
    const { channelId } = useParams()
    const { subscribe } = useWebSocket()
    const [channel, setChannel] = useState<Channel | null>(null)
    const [messages, setMessages] = useState<Message[]>([])
    const [loadedChannelId, setLoadedChannelId] = useState<string | undefined>(undefined)
    const [newMessage, setNewMessage] = useState("")
    const messagesEndRef = useRef<HTMLDivElement>(null)
    const isInitialScrollRef = useRef(true)

    const isLoading = !channelId || loadedChannelId !== channelId

    useLayoutEffect(() => {
        if (isLoading) return

        if (isInitialScrollRef.current) {
            isInitialScrollRef.current = false
            const supportsScrollInitialTarget =
                typeof CSS !== "undefined" && CSS.supports("scroll-initial-target", "nearest")
            if (!supportsScrollInitialTarget) {
                messagesEndRef.current?.scrollIntoView({ behavior: "instant", block: "end" })
            }
            return
        }

        messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })
    }, [messages, isLoading])

    useEffect(() => {
        if (!channelId) return

        let cancelled = false
        isInitialScrollRef.current = true

        const loadChannelData = async () => {
            try {
                const [channelData, messagesData] = await Promise.all([
                    apiFetch(`/channels/${channelId}`),
                    apiFetch(`/channels/${channelId}/messages`)
                ])

                if (cancelled) return

                setChannel(channelData as Channel)

                const fetchedMessages = (messagesData as Message[]) || []
                setMessages(fetchedMessages.reverse())
            } catch (error) {
                if (cancelled) return
                console.error("Failed to load channel data", error)
                setChannel(null)
                setMessages([])
            } finally {
                if (!cancelled) {
                    setLoadedChannelId(channelId)
                }
            }
        }

        loadChannelData()

        return () => {
            cancelled = true
        }
    }, [channelId])

    useEffect(() => {
        return subscribe((event) => {
            if (event.type === "MESSAGE_CREATE") {
                if (event.data.channel_id.toString() !== channelId) return

                setMessages((prev) =>
                    prev.some((msg) => msg.id === event.data.id) ? prev : [...prev, event.data]
                )
            } else if (event.type === "CHANNEL_UPDATE") {
                if (event.data.id.toString() !== channelId) return

                setChannel(event.data)
            }
        })
    }, [channelId, subscribe])

    const handleSendMessage = async (e: React.SyntheticEvent) => {
        e.preventDefault()

        if (!newMessage.trim()) return

        const contentToSubmit = newMessage
        setNewMessage("")

        try {
            await apiFetch(`/channels/${channelId}/messages`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ content: contentToSubmit }),
            })
        } catch (error) {
            console.error("Failed to send message", error)
            setNewMessage(contentToSubmit)
        }
    }

    if (isLoading) {
        return (
            <div className="flex-1 flex items-center justify-center bg-[#313338] text-gray-400">
                Loading...
            </div>
        )
    }

    return (
        <div className="flex-1 flex flex-col h-full bg-[#313338] text-gray-100">
            <div className="h-12 border-b border-[#1E1F22] flex items-center px-4 shadow-sm shrink-0">
                <div className="flex items-center gap-2 font-bold text-base">
                    {channel?.type === "voice" ? <IconVolume className="h-5 w-5 text-gray-400" /> : <IconHash className="h-5 w-5 text-gray-400" />}
                    {channel?.name}
                </div>
            </div>

            <div key={channelId} className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
                {messages.length === 0 ? (
                    <div className="flex flex-col justify-end h-full">
                        <div className="mb-4">
                            <div className="h-12 w-12 rounded-full bg-[#404249] flex items-center justify-center mb-2">
                                <IconHash className="h-8 w-8 text-white" />
                            </div>
                            <h1 className="text-3xl font-bold mb-2">Welcome to #{channel?.name}!</h1>
                            <p className="text-gray-400">This is the start of the #{channel?.name} channel.</p>
                        </div>
                    </div>
                ) : (
                    messages.map((msg) => (
                        <div key={msg.id} className="flex gap-4 hover:bg-[#2E3035] p-1 -mx-1 rounded transition-colors">
                            <Avatar className="h-10 w-10 mt-0.5">
                                <AvatarImage src={msg.sender.avatar_url || undefined} />
                                <AvatarFallback className="bg-indigo-500 text-white">
                                    {msg.sender.username.slice(0, 2).toUpperCase()}
                                </AvatarFallback>
                            </Avatar>
                            <div className="flex flex-col">
                                <div className="flex items-baseline gap-2">
                                    <span className="font-medium text-green-400">{msg.sender.username}</span>
                                    <span className="text-xs text-gray-400">
                                        {new Date(msg.created_at).toLocaleString()}
                                    </span>
                                </div>
                                <span className="text-gray-200">{msg.content}</span>
                            </div>
                        </div>
                    ))
                )}
                <div ref={messagesEndRef} className="scroll-mb-4 [scroll-initial-target:nearest]" />
            </div>

            <form onSubmit={handleSendMessage} className="p-4 pt-0 shrink-0">
                <div className="bg-[#383A40] rounded-lg flex items-center px-4">
                    <input
                        type="text"
                        value={newMessage}
                        onChange={(e) => setNewMessage(e.target.value)}
                        placeholder={`Message #${channel?.name || "channel"}`}
                        className="bg-transparent w-full h-11 text-gray-200 placeholder-gray-400 focus:outline-none"
                        autoComplete="off"
                    />
                </div>
            </form>
        </div>
    )
}