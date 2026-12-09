import { useEffect, useRef, useState, type ChangeEvent } from "react";
import type { PlaygroundChatResult, PlaygroundProfileResult } from "../../../shared/ipc.js";
import { useI18n } from "../context/I18nContext";
import { useSound } from "../context/SoundContext";
import { Icons } from "./Icons";

export function AiPlaygroundPanel() {
  const { t } = useI18n();
  const { play } = useSound();

  const [profileName, setProfileName] = useState("Camila");
  const [profileAge, setProfileAge] = useState("25");
  const [profileBio, setProfileBio] = useState(() => t.preferences.playground.defaultSampleBio);
  const bioTouchedRef = useRef(false);

  useEffect(() => {
    if (!bioTouchedRef.current) {
      setProfileBio(t.preferences.playground.defaultSampleBio);
    }
  }, [t.preferences.playground.defaultSampleBio]);
  const [photoDataUrl, setPhotoDataUrl] = useState("");
  const [photoName, setPhotoName] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileResult, setProfileResult] = useState<PlaygroundProfileResult | null>(null);
  const [profileError, setProfileError] = useState("");

  const [matchMessage, setMatchMessage] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatResult, setChatResult] = useState<PlaygroundChatResult | null>(null);
  const [chatError, setChatError] = useState("");

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPhotoDataUrl(reader.result);
        setPhotoName(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const runProfileTest = async () => {
    setProfileBusy(true);
    setProfileError("");
    try {
      const res = await window.cupibot.testPlaygroundProfile({
        name: profileName,
        age: profileAge,
        bio: profileBio,
        photos: photoDataUrl ? [photoDataUrl] : [],
      });
      setProfileResult(res);
      play(res.approved ? "success" : "click");
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : String(error));
      play("error");
    } finally {
      setProfileBusy(false);
    }
  };

  const runChatTest = async () => {
    if (!matchMessage.trim()) return;
    setChatBusy(true);
    setChatError("");
    try {
      const res = await window.cupibot.testPlaygroundChat({
        matchName: profileName || "Match",
        matchAge: profileAge,
        matchBio: profileBio,
        messages: [{ sender: "them", content: matchMessage.trim() }],
      });
      setChatResult(res);
      play("success");
    } catch (error) {
      setChatError(error instanceof Error ? error.message : String(error));
      play("error");
    } finally {
      setChatBusy(false);
    }
  };

  return (
    <div className="stack-gap">
      <section className="panel">
        <h2>{t.preferences.playground.profileTitle}</h2>
        <p className="field-hint">{t.preferences.playground.profileSubtitle}</p>

        <div className="grid-2" style={{ marginTop: 12 }}>
          <div className="field">
            <label htmlFor="pg-name">{t.preferences.playground.nameLabel}</label>
            <input id="pg-name" type="text" value={profileName} onChange={(e) => setProfileName(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="pg-age">{t.preferences.playground.ageLabel}</label>
            <input id="pg-age" type="text" value={profileAge} onChange={(e) => setProfileAge(e.target.value)} />
          </div>
        </div>

        <div className="field" style={{ marginTop: 10 }}>
          <label htmlFor="pg-bio">{t.preferences.playground.bioLabel}</label>
          <textarea
            id="pg-bio"
            rows={2}
            value={profileBio}
            onChange={(e) => {
              bioTouchedRef.current = true;
              setProfileBio(e.target.value);
            }}
          />
        </div>

        <div className="field" style={{ marginTop: 10 }}>
          <label htmlFor="pg-photo">{t.preferences.playground.photoLabel}</label>
          <div className="actions-row">
            <input id="pg-photo" type="file" accept="image/*" onChange={handleFileChange} />
            {photoDataUrl && (
              <button
                type="button"
                className="secondary compact-btn"
                onClick={() => {
                  setPhotoDataUrl("");
                  setPhotoName("");
                }}
              >
                {t.preferences.playground.clearPhoto} ({photoName})
              </button>
            )}
          </div>
        </div>

        <div className="actions-row" style={{ marginTop: 12 }}>
          <button type="button" disabled={profileBusy} onClick={() => { void runProfileTest(); }}>
            <Icons.Sparkles size={14} />
            {profileBusy ? t.preferences.playground.runningTest : t.preferences.playground.runProfileTest}
          </button>
        </div>

        {profileError && <p className="error-text" role="alert" style={{ marginTop: 10 }}>{profileError}</p>}

        {profileResult && (
          <div className="qa-card" style={{ marginTop: 12 }}>
            <div className="actions-row">
              <span className={`status-pill ${profileResult.approved ? "ok" : "bad"}`}>
                {profileResult.approved
                  ? t.preferences.playground.verdictApproved
                  : t.preferences.playground.verdictRejected(profileResult.rejectedBy ?? "filter")}
              </span>
              {profileResult.score !== undefined && (
                <span className="mono-badge">{profileResult.score}/10</span>
              )}
              <span className="muted-caption">{profileResult.durationMs}ms</span>
            </div>
            {profileResult.reason && <p className="field-hint" style={{ marginTop: 6 }}>{profileResult.reason}</p>}
            {profileResult.opener && (
              <p style={{ marginTop: 8 }}>
                <strong>{t.preferences.playground.openerPreviewLabel}:</strong> {profileResult.opener}
              </p>
            )}
          </div>
        )}
      </section>

      <section className="panel">
        <h2>{t.preferences.playground.chatTitle}</h2>
        <p className="field-hint">{t.preferences.playground.chatSubtitle}</p>

        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor="pg-chat-msg">{t.preferences.playground.matchMessageLabel}</label>
          <input
            id="pg-chat-msg"
            type="text"
            placeholder={t.preferences.playground.matchMessagePlaceholder}
            value={matchMessage}
            onChange={(e) => setMatchMessage(e.target.value)}
          />
        </div>

        <div className="actions-row" style={{ marginTop: 12 }}>
          <button
            type="button"
            disabled={chatBusy || !matchMessage.trim()}
            onClick={() => { void runChatTest(); }}
          >
            <Icons.MessageSquare size={14} />
            {chatBusy ? t.preferences.playground.runningTest : t.preferences.playground.runChatTest}
          </button>
        </div>

        {chatError && <p className="error-text" role="alert" style={{ marginTop: 10 }}>{chatError}</p>}

        {chatResult && (
          <div className="qa-card" style={{ marginTop: 12 }}>
            <p>
              <strong>{t.preferences.playground.replyPreviewLabel}:</strong> {chatResult.reply}
            </p>
            {chatResult.unknownQuestions.length > 0 && (
              <p className="field-hint" style={{ marginTop: 6 }}>
                <strong>{t.preferences.playground.unknownDetectedLabel}:</strong>{" "}
                {chatResult.unknownQuestions.join("; ")}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
