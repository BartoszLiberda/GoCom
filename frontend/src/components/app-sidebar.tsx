import { useCallback, useEffect, useState } from "react"
import { apiFetch } from "@/lib/api"
import { NavUser } from "@/components/navUser.tsx";
import { useNavigate, useParams } from "react-router-dom";
import { useWebSocket, type Channel, type Category } from "@/context/WebSocketContext";

import {
    Sidebar,
    SidebarContent,
    SidebarGroup,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarFooter,
    SidebarGroupContent,
    SidebarGroupLabel,
} from "@/components/ui/sidebar"

import {
    IconHash,
    IconVolume,
    IconUserPlus,
    IconSettings,
    IconTrash,
    IconCategoryPlus,
} from "@tabler/icons-react"

import { Separator } from "@/components/ui/separator"

import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuTrigger,
    ContextMenuSeparator,
} from "@/components/ui/context-menu"

import { CreateSidebarItemModal, type CreateMode } from "@/components/modals/create-sidebar-item-modal"
import { EditSidebarItemModal, type EditTarget } from "@/components/modals/edit-sidebar-item-modal"
import { ServerSettingsModal } from "@/components/modals/server-settings-modal"


interface ServerSettings {
    server_name: string
}

interface ChannelsResponse {
    categories: Category[]
    top_channels: Channel[]
}

type ContextTarget =
    | { type: "sidebar" }
    | { type: "channel"; channel: Channel }
    | { type: "category"; category: Category }

export function AppSidebar() {
    const [serverName, setServerName] = useState<string>("Loading...")
    const [categories, setCategories] = useState<Category[]>([])
    const [topChannels, setTopChannels] = useState<Channel[]>([])

    const [createMode, setCreateMode] = useState<CreateMode>(null)
    const [editTarget, setEditTarget] = useState<EditTarget>(null)
    const [isServerSettingsOpen, setIsServerSettingsOpen] = useState(false)

    const [contextTarget, setContextTarget] = useState<ContextTarget>({ type: "sidebar" })

    const navigate = useNavigate()
    const { channelId } = useParams<{ channelId: string }>()
    const { subscribe } = useWebSocket()

    const fetchChannels = useCallback(async () => {
        try {
            const channelsData = await apiFetch("/channels")
            setCategories((channelsData as ChannelsResponse).categories || [])
            setTopChannels((channelsData as ChannelsResponse).top_channels || [])
        } catch (error) {
            console.log("Failed to load channels", error)
        }
    }, [])

    const handleDeleteChannel = async (channel: Channel) => {
        try {
            await apiFetch(`/channels/${channel.id}`, { method: "DELETE" })
        } catch (error) {
            console.error("Failed to delete channel", error)
        }
    }

    const handleDeleteCategory = async (category: Category) => {
        try {
            await apiFetch(`/categories/${category.id}`, { method: "DELETE" })
        } catch (error) {
            console.error("Failed to delete category", error)
        }
    }

    const handleGenerateInvite = async () => {
        try {
            const res = await apiFetch("/invites", { method: "POST" })
            const code = (res as any).code
            
            const inviteUrl = `${window.location.origin}/invite/${code}`
            
            await navigator.clipboard.writeText(inviteUrl)
            alert("Invite link copied to clipboard!\n" + inviteUrl)
        } catch (error) {
            console.error("Failed to generate invite", error)
            alert("Failed to generate invite link.")
        }
    }

    useEffect(() => {
        const fetchServerSettings = async () => {
            try {
                const serverData = await apiFetch("/server")
                setServerName((serverData as ServerSettings).server_name)
            } catch (error) {
                console.log("Failed to load server settings", error)
            }
        }
        fetchServerSettings()
        fetchChannels()
    }, [fetchChannels])

    useEffect(() => {
        return subscribe((event) => {
            switch (event.type) {
                case "CHANNEL_CREATE": {
                    const ch = event.data
                    if (ch.category_id === null) {
                        setTopChannels((prev) =>
                            prev.some((c) => c.id === ch.id) ? prev : [...prev, ch]
                        )
                    } else {
                        setCategories((prev) =>
                            prev.map((cat) =>
                                cat.id === ch.category_id && !cat.channels.some((c) => c.id === ch.id)
                                    ? { ...cat, channels: [...cat.channels, ch] }
                                    : cat
                            )
                        )
                    }
                    break
                }

                case "CHANNEL_UPDATE": {
                    const ch = event.data
                    setTopChannels((prev) => {
                        const filtered = prev.filter((c) => c.id !== ch.id)
                        if (ch.category_id === null) {
                            const existingIndex = prev.findIndex((c) => c.id === ch.id)
                            if (existingIndex !== -1) {
                                return prev.map((c) => (c.id === ch.id ? ch : c))
                            }
                            return [...filtered, ch]
                        }
                        return filtered
                    })
                    setCategories((prev) =>
                        prev.map((cat) => {
                            const existingIndex = cat.channels.findIndex((c) => c.id === ch.id)
                            if (cat.id === ch.category_id) {
                                if (existingIndex !== -1) {
                                    return {
                                        ...cat,
                                        channels: cat.channels.map((c) => (c.id === ch.id ? ch : c)),
                                    }
                                }
                                return { ...cat, channels: [...cat.channels, ch] }
                            }
                            if (existingIndex !== -1) {
                                return {
                                    ...cat,
                                    channels: cat.channels.filter((c) => c.id !== ch.id),
                                }
                            }
                            return cat
                        })
                    )
                    break
                }

                case "CHANNEL_DELETE": {
                    const { id } = event.data
                    setTopChannels((prev) => prev.filter((c) => c.id !== id))
                    setCategories((prev) =>
                        prev.map((cat) => ({
                            ...cat,
                            channels: cat.channels.filter((c) => c.id !== id),
                        }))
                    )
                    if (Number(channelId) === id) {
                        navigate("/channels/@me")
                    }
                    break
                }

                case "CATEGORY_CREATE": {
                    const cat = event.data
                    setCategories((prev) =>
                        prev.some((c) => c.id === cat.id) ? prev : [...prev, cat]
                    )
                    break
                }

                case "CATEGORY_UPDATE": {
                    const { id, name } = event.data
                    setCategories((prev) =>
                        prev.map((cat) => (cat.id === id ? { ...cat, name } : cat))
                    )
                    break
                }

                case "CATEGORY_DELETE": {
                    fetchChannels()
                    break
                }

                case "SERVER_UPDATE": {
                    setServerName(event.data.server_name)
                    break
                }
            }
        })
    }, [subscribe, channelId, navigate, fetchChannels])

    return (
        <div className="flex">
            <Sidebar>
                <SidebarHeader>
                    <SidebarMenu>
                        <div className="flex items-center justify-between group">
                            <SidebarMenuItem>
                                <h1 className="font-bold text-xl">{serverName}</h1>
                            </SidebarMenuItem>
                            <div className="flex items-center justify-between">
                                <SidebarMenuButton
                                    onClick={() => setIsServerSettingsOpen(true)}
                                    className="flex justify-center w-8 h-8 rounded text-white"
                                    title="Server Settings"
                                >
                                    <IconSettings className="w-5! h-5!" />
                                </SidebarMenuButton>
                                <SidebarMenuButton 
                                    onClick={handleGenerateInvite}
                                    className="flex justify-center w-8 h-8 rounded text-white"
                                    title="Invite People"
                                >
                                    <IconUserPlus className="h-5! w-5!" />
                                </SidebarMenuButton>
                            </div>
                        </div>
                    </SidebarMenu>
                </SidebarHeader>
                <Separator/>
                <ContextMenu>
                    <ContextMenuTrigger 
                        className="flex-1 flex flex-col min-h-0"
                        onContextMenuCapture={() => setContextTarget({ type: "sidebar" })}
                    >
                        <SidebarContent>
                            {/* Render any top-level channels (not in a category) */}
                            {topChannels.length > 0 && (
                                <SidebarGroup>
                                    <SidebarGroupContent>
                                        <SidebarMenu>
                                            {topChannels.map((channel) => (
                                                <SidebarMenuItem 
                                                    key={channel.id}
                                                    onContextMenu={() => setContextTarget({ type: "channel", channel })}
                                                >
                                                    <SidebarMenuButton onClick={() => navigate(`/channels/@me/${channel.id}`)}>
                                                        {channel.type === "voice" ? <IconVolume className="h-4 w-4 opacity-70" /> : <IconHash className="h-4 w-4 opacity-70" />}
                                                        <span>{channel.name}</span>
                                                    </SidebarMenuButton> 
                                                </SidebarMenuItem>
                                            ))}
                                        </SidebarMenu>
                                    </SidebarGroupContent>
                                </SidebarGroup>
                            )}

                            {/* Render Categories and their nested channels */}
                            {categories.map((category) => (
                                <SidebarGroup key={category.id}>
                                    <SidebarGroupLabel 
                                        className="uppercase text-xs font-bold tracking-wider opacity-70"
                                        onContextMenu={() => setContextTarget({ type: "category", category })}
                                    >
                                        {category.name}
                                    </SidebarGroupLabel>
                                    <SidebarGroupContent>
                                        <SidebarMenu>
                                            {category.channels.map((channel) => (
                                                <SidebarMenuItem 
                                                    key={channel.id}
                                                    onContextMenu={() => setContextTarget({ type: "channel", channel })}
                                                >
                                                    <SidebarMenuButton 
                                                        onClick={() => navigate(`/channels/@me/${channel.id}`)}
                                                        className="pl-5"
                                                    >
                                                        {channel.type === "voice" ? <IconVolume className="h-4 w-4 opacity-70" /> : <IconHash className="h-4 w-4 opacity-70" />}
                                                        <span>{channel.name}</span>
                                                    </SidebarMenuButton>
                                                </SidebarMenuItem>
                                            ))}
                                        </SidebarMenu>
                                    </SidebarGroupContent>
                                </SidebarGroup>
                            ))}
                        </SidebarContent>
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                       {contextTarget.type === "channel" && (
                            <>
                                <ContextMenuItem
                                    onClick={() =>
                                        setEditTarget({
                                            type: "channel",
                                            channel: contextTarget.channel,
                                        })
                                    }
                                >
                                    <IconSettings className="opacity-70" />
                                    Edit
                                </ContextMenuItem>
                                <ContextMenuItem
                                    variant="destructive"
                                    onClick={() => handleDeleteChannel(contextTarget.channel)}
                                >
                                    <IconTrash className="opacity-70" />
                                    Delete
                                </ContextMenuItem>
                            </>
                        )}

                        {contextTarget.type === "category" && (
                            <>
                                <ContextMenuItem className="gap-2" onClick={() => setCreateMode("text")}>
                                    <IconHash className="opacity-70" />
                                    New Text Channel
                                </ContextMenuItem>
                                <ContextMenuItem className="gap-2" onClick={() => setCreateMode("voice")}>
                                    <IconVolume className="opacity-70" />
                                    New Voice Channel
                                </ContextMenuItem>
                                <ContextMenuSeparator />
                                <ContextMenuItem
                                    className="gap-2"
                                    onClick={() =>
                                        setEditTarget({
                                            type: "category",
                                            category: contextTarget.category,
                                        })
                                    }
                                >
                                    <IconSettings className="opacity-70" />
                                    Edit Category
                                </ContextMenuItem>
                                <ContextMenuItem
                                    variant="destructive"
                                    onClick={() => handleDeleteCategory(contextTarget.category)}
                                >
                                    <IconTrash className="opacity-70" />
                                    Delete Category
                                </ContextMenuItem>
                            </>
                        )}

                        {contextTarget.type === "sidebar" && (
                            <>
                                <ContextMenuItem className="gap-2" onClick={() => setCreateMode("text")}>
                                    <IconHash className="opacity-70" />
                                    New Text Channel
                                </ContextMenuItem>
                                <ContextMenuItem className="gap-2" onClick={() => setCreateMode("voice")}>
                                    <IconVolume className="opacity-70" />
                                    New Voice Channel
                                </ContextMenuItem>
                                <ContextMenuSeparator />
                                <ContextMenuItem className="gap-2" onClick={() => setCreateMode("category")}>
                                    <IconCategoryPlus className="opacity-70"/>
                                    New Category
                                </ContextMenuItem>
                            </>
                        )}
                    </ContextMenuContent>
                </ContextMenu>
                <Separator/>
                <SidebarFooter>
                    <SidebarMenu>
                        <SidebarMenuItem>
                            <NavUser/>
                        </SidebarMenuItem>
                    </SidebarMenu>
                </SidebarFooter>
            </Sidebar>
            <Separator orientation="vertical"/>
            <CreateSidebarItemModal
                mode={createMode}
                categoryId={contextTarget.type === "category" ? contextTarget.category.id : null}
                onClose={() => setCreateMode(null)}
            />
            <EditSidebarItemModal
                target={editTarget}
                categories={categories}
                onClose={() => setEditTarget(null)}
            />
            <ServerSettingsModal
                open={isServerSettingsOpen}
                currentName={serverName}
                onClose={() => setIsServerSettingsOpen(false)}
            />
        </div>
    )
}
