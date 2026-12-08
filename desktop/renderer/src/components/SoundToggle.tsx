import { useI18n } from "../context/I18nContext";
import { useSound } from "../context/SoundContext";
import { Icons } from "./Icons";

export function SoundToggle() {
  const { enabled, toggle } = useSound();
  const { t } = useI18n();
  const label = enabled ? t.sidebar.muteTitle : t.sidebar.unmuteTitle;

  return (
    <button
      type="button"
      className={`icon-utility-btn ${enabled ? "is-active" : ""}`}
      onClick={toggle}
      aria-pressed={enabled}
      aria-label={label}
      title={label}
    >
      {enabled ? <Icons.VolumeOn size={15} /> : <Icons.VolumeOff size={15} />}
    </button>
  );
}
