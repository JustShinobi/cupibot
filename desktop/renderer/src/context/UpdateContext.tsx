import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { UpdateState } from "../../../shared/ipc.js";
import { useSound } from "./SoundContext";

interface UpdateContextValue {
  state: UpdateState | null;
  bannerDismissed: boolean;
  bootstrapRunning: boolean;
  checkForUpdates: () => Promise<void>;
  downloadAndInstall: () => Promise<void>;
  installReady: () => Promise<void>;
  dismissBanner: () => void;
}

const UpdateContext = createContext<UpdateContextValue | null>(null);

export function formatUpdateBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) {
    return `${mb.toFixed(1)} MB`;
  }
  const kb = bytes / 1024;
  if (kb >= 1) {
    return `${kb.toFixed(0)} KB`;
  }
  return `${Math.round(bytes)} B`;
}

export function UpdateProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<UpdateState | null>(null);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [bootstrapRunning, setBootstrapRunning] = useState(false);
  const { play } = useSound();

  useEffect(() => {
    if (!window.cupibot?.getUpdateState || !window.cupibot?.onUpdateState) {
      return;
    }

    void window.cupibot.getUpdateState().then(setState).catch(() => undefined);

    const unsubscribeUpdate = window.cupibot.onUpdateState((nextState) => {
      setState(nextState);
    });

    const unsubscribeBootstrap = window.cupibot.onBootstrapProgress
      ? window.cupibot.onBootstrapProgress((progress) => {
        setBootstrapRunning(progress.step !== "complete");
      })
      : () => undefined;

    return () => {
      unsubscribeUpdate();
      unsubscribeBootstrap();
    };
  }, []);

  const checkForUpdates = useCallback(async () => {
    if (!window.cupibot?.checkForUpdates) {
      return;
    }
    play("click");
    setDismissedKey(null);
    try {
      const next = await window.cupibot.checkForUpdates();
      setState(next);
    } catch {
      // Error is reflected via updater:state
    }
  }, [play]);

  const downloadAndInstall = useCallback(async () => {
    if (!window.cupibot?.downloadAndInstallUpdate) {
      return;
    }
    play("start");
    setDismissedKey(null);
    try {
      const next = await window.cupibot.downloadAndInstallUpdate();
      setState(next);
      if (next.phase === "ready") {
        play("complete");
      }
    } catch {
      play("error");
    }
  }, [play]);

  const installReady = useCallback(async () => {
    if (!window.cupibot?.installReadyUpdate) {
      return;
    }
    play("start");
    setDismissedKey(null);
    try {
      await window.cupibot.installReadyUpdate();
    } catch {
      play("error");
    }
  }, [play]);

  const currentBannerKey = state
    ? `${state.phase}:${state.latestVersion ?? ""}:${state.errorMessage ?? ""}`
    : null;

  const dismissBanner = useCallback(() => {
    if (currentBannerKey) {
      setDismissedKey(currentBannerKey);
    }
  }, [currentBannerKey]);

  const bannerDismissed = Boolean(currentBannerKey && dismissedKey === currentBannerKey);

  const value = useMemo<UpdateContextValue>(
    () => ({
      state,
      bannerDismissed,
      bootstrapRunning,
      checkForUpdates,
      downloadAndInstall,
      installReady,
      dismissBanner,
    }),
    [state, bannerDismissed, bootstrapRunning, checkForUpdates, downloadAndInstall, installReady, dismissBanner],
  );

  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
}

export function useUpdater(): UpdateContextValue {
  const ctx = useContext(UpdateContext);
  if (!ctx) {
    throw new Error("useUpdater must be used inside UpdateProvider");
  }
  return ctx;
}
