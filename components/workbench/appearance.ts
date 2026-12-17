import type { UserPreferences } from "@/lib/types"

export function applyAppearance(preferences: UserPreferences) {
  const root = document.documentElement
  root.classList.toggle("dark", preferences.theme === "dark")
  root.classList.toggle("light", preferences.theme !== "dark")
  root.dataset.font = preferences.fontSize
}
