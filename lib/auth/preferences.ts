import type { FontSizePreference, ThemePreference, UserPreferences } from "@/lib/types"

export type Preferences = UserPreferences & { onboarded: boolean }

export function defaultPreferences(): Preferences {
  return { theme: "light", fontSize: "md", onboarded: false }
}

export function normalizePreferences(input?: Partial<Preferences> | null): Preferences {
  const theme: ThemePreference = input?.theme === "dark" ? "dark" : "light"
  const fontSize: FontSizePreference = input?.fontSize === "sm" || input?.fontSize === "lg" ? input.fontSize : "md"
  return { theme, fontSize, onboarded: input?.onboarded === true }
}

export function appearanceValue(preferences: UserPreferences) {
  return `${preferences.theme}:${preferences.fontSize}`
}

export function parseAppearance(value?: string | null): Preferences {
  const [theme, fontSize] = (value ?? "").split(":")
  return normalizePreferences({
    theme: theme === "dark" ? "dark" : "light",
    fontSize: fontSize === "sm" || fontSize === "md" || fontSize === "lg" ? fontSize : "md",
  })
}
