import { useEffect, useState } from "react";

export type DataSaverMode = "auto" | "on" | "off";

const STORAGE_KEY = "afh_data_saver_mode";
const CHANGE_EVENT = "afh:data-saver-changed";

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

function getNavigatorConnection(): NetworkInformationLike | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as unknown as { connection?: NetworkInformationLike }).connection;
}

export function isBrowserSaveDataEnabled(): boolean {
  const conn = getNavigatorConnection();
  if (!conn) return false;
  if (conn.saveData === true) return true;
  const eff = String(conn.effectiveType || "").toLowerCase();
  return eff === "slow-2g" || eff === "2g";
}

export function getDataSaverMode(): DataSaverMode {
  if (typeof window === "undefined") return "auto";
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === "on" || raw === "off" || raw === "auto") return raw;
  } catch {}
  return "auto";
}

export function isDataSaverActive(): boolean {
  const mode = getDataSaverMode();
  if (mode === "on") return true;
  if (mode === "off") return false;
  return isBrowserSaveDataEnabled();
}

export function setDataSaverMode(nextMode: DataSaverMode): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, nextMode);
  } catch {}
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { mode: nextMode } }));
}

export function toggleDataSaver(): boolean {
  const currentlyActive = isDataSaverActive();
  const nextMode: DataSaverMode = currentlyActive ? "off" : "on";
  setDataSaverMode(nextMode);
  return !currentlyActive;
}

export function useDataSaver() {
  const [mode, setModeState] = useState<DataSaverMode>(() => getDataSaverMode());
  const [browserSaveData, setBrowserSaveData] = useState<boolean>(() => isBrowserSaveDataEnabled());

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sync = () => {
      setModeState(getDataSaverMode());
      setBrowserSaveData(isBrowserSaveDataEnabled());
    };
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    const conn = getNavigatorConnection();
    conn?.addEventListener?.("change", sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
      conn?.removeEventListener?.("change", sync);
    };
  }, []);

  const isDataSaver = mode === "on" ? true : mode === "off" ? false : browserSaveData;

  return {
    mode,
    isDataSaver,
    browserSaveData,
    setMode: setDataSaverMode,
    toggle: toggleDataSaver,
  };
}
