import { useI18n } from "../context/I18nContext";
import { useSound } from "../context/SoundContext";
import { useTheme } from "../context/ThemeContext";
import { Icons } from "./Icons";

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const { play } = useSound();
  const { t } = useI18n();
  const isDark = theme === "dark";
  const label = isDark ? t.sidebar.switchToLight : t.sidebar.switchToDark;

  return (
    <button
      type="button"
      className="icon-utility-btn"
      aria-label={label}
      title={label}
      onClick={() => {
        play("toggle");
        toggleTheme();
      }}
    >
      {isDark ? <Icons.Sun size={15} /> : <Icons.Moon size={15} />}
    </button>
  );
}
