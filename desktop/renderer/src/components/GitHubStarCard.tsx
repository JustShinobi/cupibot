import { REPO_URL } from "../constants/branding";
import { useI18n } from "../context/I18nContext";

export function GitHubStarCard() {
  const { t } = useI18n();

  return (
    <a
      className="github-star-card"
      href={REPO_URL}
      target="_blank"
      rel="noopener noreferrer"
    >
      <span className="github-star-card-label">{t.repo.badge}</span>
      <strong>{t.repo.title}</strong>
      <p>{t.repo.lead}</p>
      <p className="github-star-card-cta">{t.repo.cta}</p>
      <span className="github-star-card-button">{t.repo.button}</span>
    </a>
  );
}
