import { useState } from "react"
import { apiFetch } from "@/lib/api"
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"

export type CreateMode = "text" | "voice" | "category" | null

interface CreateSidebarItemModalProps {
    mode: CreateMode
    categoryId?: number | null
    onClose: () => void
}

export function CreateSidebarItemModal({
    mode,
    categoryId,
    onClose,
}: CreateSidebarItemModalProps) {
    const [name, setName] = useState("")
    const [isSubmitting, setIsSubmitting] = useState(false)

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!name.trim() || !mode) return

        setIsSubmitting(true)
        try {
            if (mode === "category") {
                await apiFetch("/categories", {
                    method: "POST",
                    body: JSON.stringify({ name: name.trim() }),
                })
            } else {
                await apiFetch("/channels", {
                    method: "POST",
                    body: JSON.stringify({
                        name: name.trim(),
                        type: mode,
                        category_id: categoryId,
                    }),
                })
            }

            setName("")
            onClose()
        } catch (error) {
            console.error("Failed to create item:", error)
        } finally {
            setIsSubmitting(false)
        }
    }

    const title =
        mode === "category"
            ? "Create Category"
            : mode === "voice"
            ? "Create Voice Channel"
            : "Create Text Channel"

    return (
        <Dialog open={mode !== null} onOpenChange={(open) => !open && onClose()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="item-name">Name</Label>
                        <Input
                            id="item-name"
                            placeholder={mode === "category" ? "e.g. General" : "e.g. announcements"}
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            autoFocus
                        />
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="ghost" onClick={onClose}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={isSubmitting || !name.trim()}>
                            {isSubmitting ? "Creating..." : "Create"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}