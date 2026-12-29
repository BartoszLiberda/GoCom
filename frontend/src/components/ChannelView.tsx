import { useEffect, useLayoutEffect, useState, useRef } from "react"
import { useParams } from "react-router-dom"
import { apiFetch } from "@/lib/api"
import { getAvatarColor } from "@/lib/avatar-color"
import { IconHash, IconPencil, IconTrash, IconVolume } from "@tabler/icons-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { useAuth } from "@/context/AuthContext"
import { useWebSocket, type Channel, type Message } from "@/context/WebSocketContext"

export function ChannelView() {
    const { channelId } = useParams()
    const { user } = useAuth()
    const { subscribe } = useWebSocket()
    const [channel, setChannel] = useState<Channel | null>(null)
    const [messages, setMessages] = useState<Message[]>([])
    const [loadedChannelId, setLoadedChannelId] = useState<string | undefined>(undefined)
    const [newMessage, setNewMessage] = useState("")
    const [editingState, setEditingState] = useState<{
        channelId: string | undefined
        messageId: number
    } | null>(null)
    const [editContent, setEditContent] = useState("")
    const [isSavingEdit, setIsSavingEdit] = useState(false)
    const [deletingMessageId, setDeletingMessageId] = useState<number | null>(null)
    const messagesEndRef = useRef<HTMLDivElement>(null)
    const isInitialScrollRef = useRef(true)
    const shouldScrollToBottomRef = useRef(false)

    const isLoading = !channelId || loadedChannelId !== channelId
    const editingMessageId =
        editingState && editingState.channelId === channelId ? editingState.messageId : null

    useLayoutEffect(() => {
        if (isLoading) return

        if (isInitialScrollRef.current) {
            isInitialScrollRef.current = false
            shouldScrollToBottomRef.current = false
            const supportsScrollInitialTarget =
                typeof CSS !== "undefined" && CSS.supports("scroll-initial-target", "nearest")
            if (!supportsScrollInitialTarget) {
                messagesEndRef.current?.scrollIntoView({ behavior: "instant", block: "end" })
            }
            return
        }

        if (shouldScrollToBottomRef.current) {
            shouldScrollToBottomRef.current = false
            messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })
        }
    }, [messages, isLoading])

    useEffect(() => {
        if (!channelId) return

        let cancelled = false
        isInitialScrollRef.current = true
        shouldScrollToBottomRef.current = false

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

                setMessages((prev) => {
                    if (prev.some((msg) => msg.id === event.data.id)) return prev
                    shouldScrollToBottomRef.current = true
                    return [...prev, event.data]
                })
            } else if (event.type === "MESSAGE_UPDATE") {
                if (event.data.channel_id.toString() !== channelId) return

                setMessages((prev) =>
                    prev.map((msg) => (msg.id === event.data.id ? event.data : msg))
                )
            } else if (event.type === "MESSAGE_DELETE") {
                if (event.data.channel_id.toString() !== channelId) return

                setMessages((prev) => prev.filter((msg) => msg.id !== event.data.id))
                setEditingState((prev) =>
                    prev?.messageId === event.data.id ? null : prev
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

    const handleStartEdit = (msg: Message) => {
        setEditingState({ channelId, messageId: msg.id })
        setEditContent(msg.content)
    }

    const handleCancelEdit = () => {
        setEditingState(null)
        setEditContent("")
    }

    const handleSaveEdit = async (e: React.FormEvent, msg: Message) => {
        e.preventDefault()
        const trimmed = editContent.trim()
        if (!trimmed || trimmed === msg.content || isSavingEdit) return

        setIsSavingEdit(true)
        try {
            await apiFetch(`/messages/${msg.id}`, {
                method: "PATCH",
                body: JSON.stringify({ content: trimmed }),
            })
            setEditingState(null)
            setEditContent("")
        } catch (error) {
            console.error("Failed to update message", error)
        } finally {
            setIsSavingEdit(false)
        }
    }

    const handleDeleteMessage = async (messageId: number) => {
        if (deletingMessageId === messageId) return

        setDeletingMessageId(messageId)
        try {
            await apiFetch(`/messages/${messageId}`, {
                method: "DELETE",
            })
        } catch (error) {
            console.error("Failed to delete message", error)
        } finally {
            setDeletingMessageId((prev) => (prev === messageId ? null : prev))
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
                    messages.map((msg) => {
                        const isOwner = msg.sender.id === user?.id
                        const isEditing = editingMessageId === msg.id
                        const trimmedEdit = editContent.trim()
                        const canSaveEdit =
                            trimmedEdit.length > 0 && trimmedEdit !== msg.content && !isSavingEdit

                        return (
                            <div
                                key={msg.id}
                                className="group relative flex gap-4 hover:bg-[#2E3035] p-1 -mx-1 rounded transition-colors"
                            >
                                <Avatar className="h-10 w-10 mt-0.5 shrink-0">
                                    <AvatarImage src={msg.sender.avatar_url || undefined} />
                                    <AvatarFallback
                                        className="text-white font-medium"
                                        style={{ backgroundColor: getAvatarColor(msg.sender.id) }}
                                    >
                                        {msg.sender.username.slice(0, 2).toUpperCase()}
                                    </AvatarFallback>
                                </Avatar>
                                <div className="flex flex-col flex-1 min-w-0">
                                    <div className="flex items-baseline gap-2">
                                        <span className="font-medium text-green-400">{msg.sender.username}</span>
                                        <span className="text-xs text-gray-400">
                                            {new Date(msg.created_at).toLocaleString()}
                                        </span>
                                    </div>
                                    {isEditing ? (
                                        <form
                                            onSubmit={(e) => handleSaveEdit(e, msg)}
                                            className="mt-1 space-y-1.5"
                                        >
                                            <input
                                                type="text"
                                                value={editContent}
                                                onChange={(e) => setEditContent(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === "Escape") {
                                                        e.preventDefault()
                                                        handleCancelEdit()
                                                    }
                                                }}
                                                disabled={isSavingEdit}
                                                autoFocus
                                                className="w-full rounded-md bg-[#383A40] px-3 py-2 text-sm text-gray-100 focus:outline-none focus:ring-1 focus:ring-indigo-400"
                                            />
                                            <div className="flex items-center gap-2 text-xs text-gray-400">
                                                <span>
                                                    escape to{" "}
                                                    <button
                                                        type="button"
                                                        onClick={handleCancelEdit}
                                                        className="text-indigo-400 hover:underline cursor-pointer"
                                                    >
                                                        cancel
                                                    </button>
                                                </span>
                                                <span>•</span>
                                                <span>
                                                    enter to{" "}
                                                    <button
                                                        type="submit"
                                                        disabled={!canSaveEdit}
                                                        className="text-indigo-400 hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer"
                                                    >
                                                        save
                                                    </button>
                                                </span>
                                            </div>
                                        </form>
                                    ) : (
                                        <span className="text-gray-200 break-words">
                                            {msg.content}
                                            {msg.is_edited && (
                                                <span
                                                    className="text-[11px] text-gray-400 ml-1"
                                                    title={new Date(msg.updated_at).toLocaleString()}
                                                >
                                                    (edited)
                                                </span>
                                            )}
                                        </span>
                                    )}
                                </div>

                                {isOwner && !isEditing && (
                                    <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute -top-2 right-2 flex items-center bg-[#2B2D31] border border-[#1E1F22] rounded-md shadow-sm">
                                        <button
                                            type="button"
                                            onClick={() => handleStartEdit(msg)}
                                            title="Edit message"
                                            aria-label="Edit message"
                                            className="p-1.5 text-gray-300 hover:text-white hover:bg-[#383A40] rounded-l-md transition-colors cursor-pointer"
                                        >
                                            <IconPencil className="h-4 w-4" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleDeleteMessage(msg.id)}
                                            disabled={deletingMessageId === msg.id}
                                            title="Delete message"
                                            aria-label="Delete message"
                                            className="p-1.5 text-gray-300 hover:text-red-400 hover:bg-[#383A40] rounded-r-md transition-colors disabled:opacity-50 cursor-pointer"
                                        >
                                            <IconTrash className="h-4 w-4" />
                                        </button>
                                    </div>
                                )}
                            </div>
                        )
                    })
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
