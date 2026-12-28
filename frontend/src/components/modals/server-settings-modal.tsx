import { useId, useState } from "react"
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

interface ServerSettingsModalProps {
    open: boolean
    currentName: string
    onClose: () => void
}

interface ServerSettingsFormProps {
    currentName: string
    onClose: () => void
}

function ServerSettingsForm({ currentName, onClose }: ServerSettingsFormProps) {
    const nameInputId = useId()
    const [name, setName] = useState(currentName)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const trimmedName = name.trim()
    const hasChanges = trimmedName !== currentName

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!trimmedName || !hasChanges) return

        setIsSubmitting(true)
        setError(null)
        try {
            await apiFetch("/server", {
                method: "PUT",
                body: JSON.stringify({ server_name: trimmedName }),
            })
            onClose()
        } catch (err) {
            console.error("Failed to update server settings:", err)
            setError(err instanceof Error ? err.message : "Failed to save changes")
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
                <Label htmlFor={nameInputId}>Server Name</Label>
                <Input
                    id={nameInputId}
                    placeholder="e.g. My Server"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={100}
                    autoFocus
                />
            </div>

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

export function ServerSettingsModal({
    open,
    currentName,
    onClose,
}: ServerSettingsModalProps) {
    return (
        <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Server Settings</DialogTitle>
                </DialogHeader>

                {open && (
                    <ServerSettingsForm
                        currentName={currentName}
                        onClose={onClose}
                    />
                )}
            </DialogContent>
        </Dialog>
    )
}
