import { useId, useState } from "react"
import { apiFetch } from "@/lib/api"
import type { Category, Channel } from "@/context/WebSocketContext"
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

export type EditTarget =
    | { type: "channel"; channel: Channel }
    | { type: "category"; category: Category }
    | null

interface EditSidebarItemModalProps {
    target: EditTarget
    categories: Category[]
    onClose: () => void
}

interface EditSidebarItemFormProps {
    target: NonNullable<EditTarget>
    categories: Category[]
    onClose: () => void
}

function EditSidebarItemForm({
    target,
    categories,
    onClose,
}: EditSidebarItemFormProps) {
    const nameInputId = useId()
    const categorySelectId = useId()

    const initialName =
        target.type === "channel" ? target.channel.name : target.category.name
    const initialCategoryId =
        target.type === "channel" && target.channel.category_id !== null
            ? String(target.channel.category_id)
            : ""

    const [name, setName] = useState(initialName)
    const [categoryId, setCategoryId] = useState(initialCategoryId)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const trimmedName = name.trim()
    const parsedCategoryId = categoryId === "" ? null : Number(categoryId)
    const hasChanges =
        target.type === "category"
            ? trimmedName !== target.category.name
            : trimmedName !== target.channel.name ||
              parsedCategoryId !== target.channel.category_id

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!trimmedName || !hasChanges) return

        setIsSubmitting(true)
        setError(null)
        try {
            if (target.type === "category") {
                await apiFetch(`/categories/${target.category.id}`, {
                    method: "PUT",
                    body: JSON.stringify({ name: trimmedName }),
                })
            } else {
                await apiFetch(`/channels/${target.channel.id}`, {
                    method: "PUT",
                    body: JSON.stringify({
                        name: trimmedName,
                        category_id: parsedCategoryId,
                    }),
                })
            }

            onClose()
        } catch (err) {
            console.error("Failed to update item:", err)
            setError(err instanceof Error ? err.message : "Failed to save changes")
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
                <Label htmlFor={nameInputId}>Name</Label>
                <Input
                    id={nameInputId}
                    placeholder={
                        target.type === "category" ? "e.g. General" : "e.g. announcements"
                    }
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoFocus
                />
            </div>

            {target.type === "channel" && (
                <div className="space-y-2">
                    <Label htmlFor={categorySelectId}>Category</Label>
                    <select
                        id={categorySelectId}
                        value={categoryId}
                        onChange={(e) => setCategoryId(e.target.value)}
                        className="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30"
                    >
                        <option value="" className="bg-popover text-popover-foreground">
                            None
                        </option>
                        {categories.map((cat) => (
                            <option
                                key={cat.id}
                                value={String(cat.id)}
                                className="bg-popover text-popover-foreground"
                            >
                                {cat.name}
                            </option>
                        ))}
                    </select>
                </div>
            )}

            {error && (
                <p role="alert" className="text-sm text-destructive">
                    {error}
                </p>
            )}

            <DialogFooter>
                <Button type="button" variant="ghost" onClick={onClose}>
                    Cancel
                </Button>
                <Button
                    type="submit"
                    disabled={isSubmitting || !trimmedName || !hasChanges}
                >
                    {isSubmitting ? "Saving..." : "Save"}
                </Button>
            </DialogFooter>
        </form>
    )
}

export function EditSidebarItemModal({
    target,
    categories,
    onClose,
}: EditSidebarItemModalProps) {
    const title =
        target?.type === "category"
            ? "Edit Category"
            : target?.channel.type === "voice"
            ? "Edit Voice Channel"
            : "Edit Text Channel"

    const targetKey = target
        ? `${target.type}-${target.type === "channel" ? target.channel.id : target.category.id}`
        : "closed"

    return (
        <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                </DialogHeader>

                {target && (
                    <EditSidebarItemForm
                        key={targetKey}
                        target={target}
                        categories={categories}
                        onClose={onClose}
                    />
                )}
            </DialogContent>
        </Dialog>
    )
}
