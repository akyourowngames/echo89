export type Theme = "neon" | "silver" | "midnight";
interface ThemeSwitcherProps { theme: Theme; themes: Record<Theme, { label: string; description: string }>; onChange: (theme: Theme) => void; }

export function ThemeSwitcher({ theme, themes, onChange }: ThemeSwitcherProps) {
  return <div className="theme-switcher" aria-label="Theme switcher">
    <span>THEME</span>
    {(Object.keys(themes) as Theme[]).map((key) => <button className={theme === key ? "selected" : ""} key={key} onClick={() => onChange(key)} aria-pressed={theme === key} title={themes[key].description}><i />{themes[key].label}</button>)}
  </div>;
}
