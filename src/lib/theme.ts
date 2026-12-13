export type Theme = "light" | "dark";

export const THEME_KEY = "salary-cap.theme.v1";

export function parseTheme(value: string | null | undefined): Theme | null {
  return value === "light" || value === "dark" ? value : null;
}

export function resolveTheme(stored: string | null | undefined, systemDark: boolean): Theme {
  return parseTheme(stored) ?? (systemDark ? "dark" : "light");
}

export function readStoredTheme(): Theme | null {
  try {
    return parseTheme(window.localStorage.getItem(THEME_KEY));
  } catch {
    return null;
  }
}

export function storeTheme(theme: Theme) {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {}
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

// Runs in <head> before first paint so a dark-mode visitor never sees a light flash.
export const themeBootScript = `(function(){try{var t=localStorage.getItem(${JSON.stringify(
  THEME_KEY,
)});if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.dataset.theme=t}catch(e){}})();`;
