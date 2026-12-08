import { useI18n } from "../context/I18nContext";
import { useSound } from "../context/SoundContext";

export function SoundToggle() {
  const { enabled, toggle } = useSound();
  const { t } = useI18n();

  return (
    <button
      type="button"
      className="sound-toggle"
      onClick={toggle}
      aria-pressed={enabled}
      title={enabled ? t.sidebar.muteTitle : t.sidebar.unmuteTitle}
    >
      {enabled ? t.sidebar.soundOn : t.sidebar.soundOff}
    </button>
  );
}
