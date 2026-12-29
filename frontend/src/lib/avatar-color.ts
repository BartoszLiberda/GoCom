const AVATAR_COLORS = [
    "#5865F2", // Indigo / Blurple
    "#248046", // Forest Green
    "#E67E22", // Orange
    "#E91E63", // Pink
    "#9B59B6", // Purple
    "#00A8FC", // Sky Blue
    "#D97706", // Amber
    "#DC2626", // Red
    "#0D9488", // Teal
    "#4F46E5", // Deep Indigo
] as const

export function getAvatarColor(seed: number | string): string {
    if (typeof seed === "number" && Number.isFinite(seed)) {
        return AVATAR_COLORS[Math.abs(seed) % AVATAR_COLORS.length]
    }
    const str = String(seed)
    let hash = 0
    for (let i = 0; i < str.length; i++) {
        hash = (hash * 31 + str.charCodeAt(i)) | 0
    }
    return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]
}
