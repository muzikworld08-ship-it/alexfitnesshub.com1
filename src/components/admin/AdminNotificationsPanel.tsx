import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  KeyRound,
  Loader2,
  Plus,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  XCircle
} from "lucide-react";
import { isEmailAdmin, useApp } from "../../context/AppContext";
import { fetchWithFirebaseAuth } from "../../lib/firebase";
import { enableWebPushForUser } from "../../services/fcmNotificationService";
import {
  ClientNotificationDiagnostics,
  collectClientNotificationDiagnostics,
  MaskedRegisteredDevice
} from "../../utils/notificationDiagnostics";

interface BackendErrorEntry {
  at: string;
  source: string;
  code: string;
  message: string;
}

interface StatusInfo {
  ok: boolean;
  adminSdkConfigured: boolean;
  adminSdkError?: string | null;
  cronSecretConfigured: boolean;
  vapidConfigured: boolean;
  vapidValidFormat?: boolean;
  fcmConfigured?: boolean;
  projectId?: string | null;
  databaseId: string | null;
  backendScheduling?: {
    endpoint: string;
    configured: boolean;
    cadence: string;
    lastRun: {
      ranAt: string;
      usersScanned: number;
      sentCount: number;
      skippedCount: number;
      failedCount: number;
      announcementsSent: number;
    } | null;
  };
  adminRegisteredDevices?: MaskedRegisteredDevice[];
  adminSettingsSynced?: {
    exists: boolean;
    pushEnabled: boolean;
    timezone: string | null;
    preferredTime: string | null;
  } | null;
  lastSuccessfulSend?: {
    id: string;
    title: string;
    category: string;
    status: string;
    delivered: number;
    deliveryModel: string;
    createdAt: string | null;
  } | null;
  recentErrors?: BackendErrorEntry[];
  note?: string;
}

interface HistoryRow {
  id: string;
  title: string;
  body: string;
  category: string;
  status: string;
  delivered: number;
  failed: number;
  createdAt: string | null;
}

interface TemplateRow {
  id: string;
  category:
    | "workout"
    | "hydration"
    | "nutrition"
    | "motivation"
    | "dailyHabit"
    | "challenge"
    | "progress"
    | "cardio"
    | "announcements";
  title: string;
  body: string;
  url: string;
  premiumOnly?: boolean;
}

type DiagTone = "ok" | "warn" | "err" | "idle";

function DiagnosticCard({
  icon,
  label,
  value,
  detail,
  tone
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  detail: string;
  tone: DiagTone;
}) {
  const toneStyles: Record<DiagTone, string> = {
    ok: "bg-emerald-500/8 border-emerald-500/30 text-emerald-800 dark:text-emerald-300",
    warn: "bg-amber-500/10 border-amber-500/35 text-amber-800 dark:text-amber-300",
    err: "bg-red-500/10 border-red-500/35 text-[#B71C1C] dark:text-red-300",
    idle: "bg-[#F7F7F7] dark:bg-white/[0.04] border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-neutral-200"
  };

  const StatusIcon =
    tone === "ok"
      ? CheckCircle2
      : tone === "err"
        ? XCircle
        : tone === "warn"
          ? AlertTriangle
          : Clock;

  return (
    <div className={`p-3.5 rounded-2xl border space-y-1.5 ${toneStyles[tone]}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider opacity-85">
          {icon}
          <span>{label}</span>
        </div>
        <StatusIcon className="w-4 h-4 shrink-0" />
      </div>
      <p className="text-xs font-black tracking-tight">{value}</p>
      <p className="text-[11px] opacity-80 leading-snug break-words">{detail}</p>
    </div>
  );
}

export default function AdminNotificationsPanel() {
  const { user } = useApp();
  const isVerifiedAdmin = Boolean(
    user?.uid && (user.role === "admin" || isEmailAdmin(user.email))
  );

  const [status, setStatus] = useState<StatusInfo | null>(null);
  const [clientDiag, setClientDiag] = useState<ClientNotificationDiagnostics | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [usingDefaults, setUsingDefaults] = useState(true);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<"ok" | "err">("ok");

  const [testCategory, setTestCategory] = useState<
    "workout" | "hydration" | "nutrition" | "cardio" | "dailyHabit" | "challenge" | "progress" | "announcements"
  >("workout");
  const [testingSelf, setTestingSelf] = useState(false);
  const [registeringDevice, setRegisteringDevice] = useState(false);

  const [sendingAnn, setSendingAnn] = useState(false);
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [annUrl, setAnnUrl] = useState("/home");
  const [annAudience, setAnnAudience] = useState<"all" | "free" | "premium" | "selected">("all");
  const [annTargetUserIds, setAnnTargetUserIds] = useState("");
  const [annSchedule, setAnnSchedule] = useState("");

  const [tplCategory, setTplCategory] = useState<TemplateRow["category"]>("workout");
  const [tplTitle, setTplTitle] = useState("");
  const [tplBody, setTplBody] = useState("");
  const [tplUrl, setTplUrl] = useState("/free-workout");
  const [tplPremium, setTplPremium] = useState(false);
  const [savingTpl, setSavingTpl] = useState(false);

  const loadAll = useCallback(async () => {
    if (!isVerifiedAdmin || !user?.uid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [localDiag, sRes, hRes, tRes] = await Promise.all([
        collectClientNotificationDiagnostics(user.uid),
        fetchWithFirebaseAuth("/api/admin/notifications/status"),
        fetchWithFirebaseAuth("/api/admin/notifications/history"),
        fetchWithFirebaseAuth("/api/admin/notifications/templates")
      ]);
      setClientDiag(localDiag);
      const [sJson, hJson, tJson] = await Promise.all([
        sRes.json().catch(() => null),
        hRes.json().catch(() => null),
        tRes.json().catch(() => null)
      ]);
      if (sJson?.ok) setStatus(sJson);
      if (hJson?.ok && Array.isArray(hJson.items)) setHistory(hJson.items);
      if (tJson?.ok && Array.isArray(tJson.items)) {
        setTemplates(tJson.items);
        setUsingDefaults(Boolean(tJson.usingDefaults));
      }
    } catch {
      setNoticeTone("err");
      setNotice("Could not load notification admin diagnostics.");
    } finally {
      setLoading(false);
    }
  }, [isVerifiedAdmin, user?.uid]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRegisterCurrentDevice = async () => {
    if (!user?.uid) return;
    setRegisteringDevice(true);
    setNotice(null);
    const res = await enableWebPushForUser(user.uid);
    setRegisteringDevice(false);
    if (res.ok === true) {
      setNoticeTone("ok");
      setNotice("This admin browser is now registered for Web Push.");
      void loadAll();
    } else if ("reason" in res) {
      setNoticeTone("err");
      setNotice(res.message);
    }
  };

  const handleTestSelf = async () => {
    setTestingSelf(true);
    setNotice(null);
    try {
      const res = await fetchWithFirebaseAuth("/api/admin/notifications/test-self", {
        method: "POST",
        body: JSON.stringify({ category: testCategory })
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) {
        setNoticeTone("ok");
        setNotice(
          `Test accepted by FCM (${testCategory}): ${data.delivered || 0} accepted, ${data.failed || 0} failed.`
        );
        void loadAll();
      } else {
        setNoticeTone("err");
        setNotice(data.error || "Test push failed.");
        void loadAll();
      }
    } catch {
      setNoticeTone("err");
      setNotice("Network error sending test push.");
    } finally {
      setTestingSelf(false);
    }
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setSendingAnn(true);
    setNotice(null);
    try {
      const res = await fetchWithFirebaseAuth("/api/admin/notifications/announce", {
        method: "POST",
        body: JSON.stringify({
          title: annTitle.trim(),
          body: annBody.trim(),
          url: annUrl.trim() || "/home",
          audience: annAudience,
          targetUserIds:
            annAudience === "selected"
              ? annTargetUserIds
                  .split(/[\s,;]+/)
                  .map((s) => s.trim())
                  .filter(Boolean)
              : undefined,
          scheduledFor: annSchedule || undefined
        })
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) {
        setNoticeTone("ok");
        setNotice(
          data.status === "scheduled"
            ? "Announcement scheduled."
            : `Announcement dispatched to FCM: ${data.delivered || 0} accepted, ${data.failed || 0} failed.`
        );
        setAnnTitle("");
        setAnnBody("");
        setAnnSchedule("");
        void loadAll();
      } else {
        setNoticeTone("err");
        setNotice(data.error || "Could not send announcement.");
      }
    } catch {
      setNoticeTone("err");
      setNotice("Network error sending announcement.");
    } finally {
      setSendingAnn(false);
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplTitle.trim() || !tplBody.trim()) return;
    setSavingTpl(true);
    setNotice(null);
    try {
      const res = await fetchWithFirebaseAuth("/api/admin/notifications/templates", {
        method: "POST",
        body: JSON.stringify({
          category: tplCategory,
          title: tplTitle.trim(),
          body: tplBody.trim(),
          url: tplUrl.trim() || "/home",
          premiumOnly: tplPremium
        })
      });
      const data = await res.json().catch(() => ({}));
      if (data.ok) {
        setNoticeTone("ok");
        setNotice("Template saved.");
        setTplTitle("");
        setTplBody("");
        void loadAll();
      } else {
        setNoticeTone("err");
        setNotice(data.error || "Could not save template.");
      }
    } finally {
      setSavingTpl(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (usingDefaults) return;
    try {
      const res = await fetchWithFirebaseAuth(
        `/api/admin/notifications/templates/${encodeURIComponent(id)}`,
        {
          method: "DELETE"
        }
      );
      const data = await res.json().catch(() => ({}));
      if (data.ok) {
        setTemplates((prev) => prev.filter((t) => t.id !== id));
      }
    } catch {}
  };

  const combinedErrors = useMemo(() => {
    const list: Array<{ at: string | null; source: string; code: string; message: string }> = [];
    if (status?.recentErrors) {
      list.push(...status.recentErrors);
    }
    if (clientDiag?.historyFallback?.recentErrors) {
      for (const item of clientDiag.historyFallback.recentErrors) {
        if (!list.some((x) => x.message === item.message)) {
          list.push(item);
        }
      }
    }
    if (clientDiag?.clientErrors) {
      for (const msg of clientDiag.clientErrors) {
        list.push({
          at: clientDiag.collectedAt,
          source: "client-browser",
          code: "client_check",
          message: msg
        });
      }
    }
    return list.slice(0, 12);
  }, [clientDiag, status]);

  if (!isVerifiedAdmin) {
    return (
      <div className="max-w-3xl mx-auto bg-white dark:bg-[#121216] border border-red-500/35 rounded-3xl p-6 flex items-center gap-3 text-sm text-[#B71C1C] dark:text-red-300">
        <ShieldAlert className="w-5 h-5 shrink-0" />
        <span className="font-bold">
          Administrator authentication is required to inspect notification diagnostics.
        </span>
      </div>
    );
  }

  // Derive 10 clean diagnostic card values without exposing secrets or tokens
  const swCard: { tone: DiagTone; value: string; detail: string } = !clientDiag
    ? { tone: "idle", value: "Checking...", detail: "Inspecting browser Service Worker..." }
    : clientDiag.serviceWorker.state === "native_container"
      ? {
          tone: "idle",
          value: "Native Capacitor Container",
          detail: "Web Service Worker disabled inside native APK/IPA; OS bridge handles alerts."
        }
      : clientDiag.serviceWorker.registered
        ? {
            tone: clientDiag.serviceWorker.hasDuplicateRegistrations ? "warn" : "ok",
            value: `Active (${clientDiag.serviceWorker.state})`,
            detail: `${clientDiag.serviceWorker.scriptPath || "/service-worker.js"} · scope ${clientDiag.serviceWorker.scope || "/"}${
              clientDiag.serviceWorker.hasDuplicateRegistrations
                ? ` · ${clientDiag.serviceWorker.registrationCount} registrations found`
                : ""
            }`
          }
        : {
            tone: "err",
            value: "Not Registered",
            detail: "Expected /service-worker.js at scope /."
          };

  const permCard: { tone: DiagTone; value: string; detail: string } = !clientDiag
    ? { tone: "idle", value: "Checking...", detail: "Checking device permission..." }
    : clientDiag.permission.status === "granted"
      ? {
          tone: "ok",
          value: "Granted",
          detail: `Environment: ${clientDiag.environment.label}`
        }
      : clientDiag.permission.status === "denied"
        ? {
            tone: "err",
            value: "Denied / Blocked",
            detail: `${clientDiag.environment.label} — enable notifications in browser or OS settings.`
          }
        : clientDiag.permission.status === "needs_ios_install"
          ? {
              tone: "warn",
              value: "Install Required (iOS)",
              detail: "Open from Home Screen (iOS 16.4+) via Safari Share -> Add to Home Screen."
            }
          : clientDiag.permission.status === "native_bridge_missing" ||
              clientDiag.permission.status === "unsupported"
            ? {
                tone: "warn",
                value:
                  clientDiag.permission.status === "native_bridge_missing"
                    ? "Native Push Plugin Missing"
                    : "Unsupported Context",
                detail: clientDiag.environment.missingNativeIntegration || clientDiag.environment.label
              }
            : {
                tone: "warn",
                value: "Not Requested Yet (default)",
                detail: `${clientDiag.environment.label} — user action required to allow push.`
              };

  const firebaseCard: { tone: DiagTone; value: string; detail: string } = !clientDiag
    ? { tone: "idle", value: "Checking...", detail: "Inspecting Firebase SDKs..." }
    : clientDiag.firebaseInit.appInitialized &&
        clientDiag.firebaseInit.firestoreInitialized &&
        status?.adminSdkConfigured
      ? {
          tone: "ok",
          value: "Client & Admin SDK Ready",
          detail: `Project ${clientDiag.firebaseInit.projectId} · DB ${status.databaseId || clientDiag.firebaseInit.databaseId}`
        }
      : clientDiag.firebaseInit.appInitialized && clientDiag.firebaseInit.firestoreInitialized
        ? {
            tone: "warn",
            value: "Client Ready · Admin SDK Missing",
            detail: `Client DB ${clientDiag.firebaseInit.databaseId} active; ${status?.adminSdkError || "set FIREBASE_SERVICE_ACCOUNT_JSON for server push."}`
          }
        : {
            tone: "err",
            value: "Initialization Incomplete",
            detail: "Verify firebase-applet-config.json initialization."
          };

  const fcmCard: { tone: DiagTone; value: string; detail: string } = !clientDiag
    ? { tone: "idle", value: "Checking...", detail: "Checking Firebase Cloud Messaging..." }
    : clientDiag.fcmConfig.browserSupported && status?.fcmConfigured
      ? {
          tone: "ok",
          value: "Client & Server FCM Active",
          detail: `Sender ID ready · SW ${clientDiag.fcmConfig.swMessagingScript}`
        }
      : clientDiag.fcmConfig.browserSupported
        ? {
            tone: "warn",
            value: "Client FCM Ready · Server Inactive",
            detail: "Browser supports FCM Messaging; backend Admin Messaging awaits FIREBASE_SERVICE_ACCOUNT_JSON."
          }
        : {
            tone: "warn",
            value: "FCM Unavailable Here",
            detail: clientDiag.environment.missingNativeIntegration || "PushManager / FCM unsupported on this browser tab."
          };

  const vapidConfiguredEither = Boolean(clientDiag?.vapidConfig.configured || status?.vapidConfigured);
  const vapidValidEither = Boolean(clientDiag?.vapidConfig.validFormat || status?.vapidValidFormat);
  const vapidCard: { tone: DiagTone; value: string; detail: string } = vapidConfiguredEither
    ? vapidValidEither
      ? {
          tone: "ok",
          value: "Configured (Valid Format)",
          detail: "VITE_FIREBASE_VAPID_KEY is set and formatted cleanly (key hidden for security)."
        }
      : {
          tone: "err",
          value: "Invalid Format",
          detail: "VITE_FIREBASE_VAPID_KEY does not match expected Web Push URL-safe base64 key format."
        }
    : {
        tone: "err",
        value: "Missing VITE_FIREBASE_VAPID_KEY",
        detail: "Required in Firebase Console -> Cloud Messaging -> Web Push certificates before client getToken()."
      };

  const deviceList = status?.adminRegisteredDevices?.length
    ? status.adminRegisteredDevices
    : clientDiag?.pushToken.devices || [];
  const tokenCount = deviceList.length;
  const tokenCard: { tone: DiagTone; value: string; detail: string } = !clientDiag
    ? { tone: "idle", value: "Checking...", detail: "Inspecting token store..." }
    : tokenCount > 0
      ? {
          tone: "ok",
          value: `${tokenCount} Registered Admin Device${tokenCount === 1 ? "" : "s"}`,
          detail: `Latest: ${deviceList[0].deviceName} (${deviceList[0].platform}, slot ${deviceList[0].idPrefix})`
        }
      : {
          tone: "warn",
          value: "No Active Token Registered",
          detail: clientDiag.pushToken.localHashRecorded
            ? `Local hash ${clientDiag.pushToken.localHashPrefix} found, but no active Firestore token record.`
            : "Turn on notifications on your device once VAPID is configured to register a push token."
        };

  const syncSettingsExists = Boolean(
    status?.adminSettingsSynced?.exists || clientDiag?.firestoreSync.settingsDocExists
  );
  const syncTimezone =
    status?.adminSettingsSynced?.timezone || clientDiag?.firestoreSync.timezone || "Not saved";
  const syncPushOn =
    status?.adminSettingsSynced?.pushEnabled ?? clientDiag?.firestoreSync.pushEnabled ?? false;
  const syncCard: { tone: DiagTone; value: string; detail: string } = !clientDiag
    ? { tone: "idle", value: "Checking...", detail: "Checking Firestore sync..." }
    : clientDiag.firestoreSync.lastError
      ? {
          tone: "err",
          value: "Sync Error",
          detail: clientDiag.firestoreSync.lastError
        }
      : syncSettingsExists
        ? {
            tone: "ok",
            value: `Synced (${syncPushOn ? "Push On" : "Push Paused"})`,
            detail: `TZ: ${syncTimezone} · ${clientDiag.firestoreSync.enabledCategoriesCount}/7 categories enabled`
          }
        : {
            tone: "warn",
            value: "No Preferences Saved Yet",
            detail: "Open Settings -> Notifications and save your preferences to create your Firestore doc."
          };

  const schedReady = Boolean(status?.backendScheduling?.configured);
  const schedCard: { tone: DiagTone; value: string; detail: string } = !status
    ? { tone: "idle", value: "Checking...", detail: "Checking scheduler endpoints..." }
    : schedReady
      ? {
          tone: "ok",
          value: "Scheduler Ready",
          detail: status.backendScheduling?.lastRun
            ? `Last run ${new Date(status.backendScheduling.lastRun.ranAt).toLocaleString()} · sent ${status.backendScheduling.lastRun.sentCount}`
            : `${status.backendScheduling?.endpoint} ready (${status.backendScheduling?.cadence})`
        }
      : {
          tone: "warn",
          value: "Missing Server Scheduler Env",
          detail: `Needs ${!status.adminSdkConfigured ? "FIREBASE_SERVICE_ACCOUNT_JSON" : ""}${
            !status.adminSdkConfigured && !status.cronSecretConfigured ? " + " : ""
          }${!status.cronSecretConfigured ? "CRON_SECRET" : ""} configured on backend.`
        };

  const lastSend =
    status?.lastSuccessfulSend ||
    (clientDiag?.historyFallback?.lastSuccess
      ? {
          ...clientDiag.historyFallback.lastSuccess,
          id: "client-fallback",
          deliveryModel: "accepted_by_fcm_provider"
        }
      : null);

  const lastSendCard: { tone: DiagTone; value: string; detail: string } = lastSend
    ? {
        tone: "ok",
        value: `${lastSend.title} (${lastSend.delivered} accepted)`,
        detail: `${lastSend.category} · Sent to push gateway ${
          lastSend.createdAt ? new Date(lastSend.createdAt).toLocaleString() : "recently"
        } (OS receipt not guaranteed)`
      }
    : {
        tone: "idle",
        value: "No Successful Sends Yet",
        detail: "Send a test push or run scheduled dispatch once server keys and tokens are configured."
      };

  const errorCard: { tone: DiagTone; value: string; detail: string } =
    combinedErrors.length > 0
      ? {
          tone: "err",
          value: `${combinedErrors.length} Diagnostic Issue${combinedErrors.length === 1 ? "" : "s"}`,
          detail: combinedErrors[0].message
        }
      : {
          tone: "ok",
          value: "0 Notification Errors",
          detail: "No delivery failures or client registration errors detected."
        };

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fade-in">
      {/* Header + Test Notification Controls */}
      <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-[#E53935]/15 text-[#E53935] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white">
                Notifications &amp; System Diagnostics
              </h2>
              <p className="text-xs text-[#525252] dark:text-neutral-400">
                Admin-only health telemetry, self-test dispatch, announcements, and message templates. Raw tokens and credentials are never exposed.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              className="min-h-[40px] px-3 rounded-xl border border-[#E5E5E5] dark:border-neutral-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh Diagnostics</span>
            </button>
            {tokenCount === 0 && !clientDiag?.environment.isCapacitor && (
              <button
                type="button"
                onClick={() => void handleRegisterCurrentDevice()}
                disabled={registeringDevice}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#E53935]/40 bg-[#E53935]/10 text-[#B71C1C] dark:text-red-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {registeringDevice ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Smartphone className="w-3.5 h-3.5" />
                )}
                <span>Register This Device</span>
              </button>
            )}
          </div>
        </div>

        {/* Admin Self-Test Bar */}
        <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-white/[0.03] border border-[#E5E5E5] dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs font-black uppercase tracking-tight text-[#171717] dark:text-white">
              Admin Device Push Self-Test
            </p>
            <p className="text-[11px] text-[#525252] dark:text-neutral-400">
              Sends a real FCM payload only to your own registered admin device records via <code className="font-mono">/api/admin/notifications/test-self</code>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={testCategory}
              onChange={(e) => setTestCategory(e.target.value as typeof testCategory)}
              aria-label="Test notification category"
              className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-700 text-xs font-semibold"
            >
              <option value="workout">WORKOUT REMINDER</option>
              <option value="hydration">WATER REMINDER</option>
              <option value="nutrition">MEAL REMINDER</option>
              <option value="cardio">CARDIO REMINDER</option>
              <option value="dailyHabit">DAILY HABIT REMINDER</option>
              <option value="challenge">CHALLENGE REMINDER</option>
              <option value="progress">PROGRESS REMINDER</option>
              <option value="announcements">ALEXFITNESSHUB TEST</option>
            </select>
            <button
              type="button"
              onClick={() => void handleTestSelf()}
              disabled={testingSelf}
              className="min-h-[40px] px-4 rounded-xl bg-[#E53935] hover:bg-[#c62828] disabled:opacity-60 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
            >
              {testingSelf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>Send Test to My Device</span>
            </button>
          </div>
        </div>

        {/* 10-Point Diagnostic Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <DiagnosticCard
            icon={<Cpu className="w-3.5 h-3.5" />}
            label="1. Service Worker"
            {...swCard}
          />
          <DiagnosticCard
            icon={<Bell className="w-3.5 h-3.5" />}
            label="2. Permission Status"
            {...permCard}
          />
          <DiagnosticCard
            icon={<Database className="w-3.5 h-3.5" />}
            label="3. Firebase Init"
            {...firebaseCard}
          />
          <DiagnosticCard
            icon={<Radio className="w-3.5 h-3.5" />}
            label="4. FCM Config"
            {...fcmCard}
          />
          <DiagnosticCard
            icon={<KeyRound className="w-3.5 h-3.5" />}
            label="5. VAPID Config"
            {...vapidCard}
          />
          <DiagnosticCard
            icon={<Smartphone className="w-3.5 h-3.5" />}
            label="6. Push Token Status"
            {...tokenCard}
          />
          <DiagnosticCard
            icon={<Database className="w-3.5 h-3.5" />}
            label="7. Firestore Sync"
            {...syncCard}
          />
          <DiagnosticCard
            icon={<Clock className="w-3.5 h-3.5" />}
            label="8. Backend Scheduler"
            {...schedCard}
          />
          <DiagnosticCard
            icon={<Send className="w-3.5 h-3.5" />}
            label="9. Last Successful Send"
            {...lastSendCard}
          />
        </div>

        {/* 10. Latest Notification Errors Panel */}
        <div className="rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-white/[0.02] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black uppercase tracking-tight text-[#171717] dark:text-white flex items-center gap-1.5">
              <AlertTriangle className={`w-4 h-4 ${combinedErrors.length > 0 ? "text-[#E53935]" : "text-emerald-600"}`} />
              10. Latest Notification Errors ({combinedErrors.length})
            </span>
            <span className="text-[11px] font-bold opacity-75">{errorCard.value}</span>
          </div>
          {combinedErrors.length === 0 ? (
            <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">
              No notification errors recorded.
            </p>
          ) : (
            <ul className="space-y-1.5 max-h-44 overflow-y-auto text-xs">
              {combinedErrors.map((err, i) => (
                <li
                  key={`${err.code}-${i}`}
                  className="p-2.5 rounded-xl bg-white dark:bg-[#121216] border border-red-500/25 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-[#B71C1C] dark:text-red-300">
                      [{err.source}] {err.code}
                    </p>
                    <p className="text-[#525252] dark:text-neutral-300 break-words">{err.message}</p>
                  </div>
                  {err.at && (
                    <span className="text-[10px] text-[#737373] dark:text-neutral-500 shrink-0 tabular-nums">
                      {new Date(err.at).toLocaleTimeString()}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {notice && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold border ${
              noticeTone === "ok"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                : "bg-red-500/10 border-red-500/30 text-[#E53935] dark:text-red-300"
            }`}
          >
            {notice}
          </div>
        )}
      </div>

      {/* Send Announcement */}
      <form
        onSubmit={handleSendAnnouncement}
        className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4"
      >
        <h3 className="text-sm font-black uppercase tracking-tight text-[#171717] dark:text-white">
          Send Announcement
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            placeholder="Title (e.g. Weekend Challenge)"
            value={annTitle}
            onChange={(e) => setAnnTitle(e.target.value)}
            required
            className="min-h-[42px] px-3.5 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-sm"
          />
          <input
            type="text"
            placeholder="Link path (e.g. /home or /cardio)"
            value={annUrl}
            onChange={(e) => setAnnUrl(e.target.value)}
            className="min-h-[42px] px-3.5 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-sm"
          />
        </div>
        <textarea
          placeholder="Short message body..."
          value={annBody}
          onChange={(e) => setAnnBody(e.target.value)}
          required
          rows={2}
          className="w-full p-3.5 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-sm"
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
          <select
            value={annAudience}
            onChange={(e) =>
              setAnnAudience(e.target.value as "all" | "free" | "premium" | "selected")
            }
            className="min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-sm"
          >
            <option value="all">Audience: All opted-in</option>
            <option value="free">Audience: Free users</option>
            <option value="premium">Audience: Premium users</option>
            <option value="selected">Audience: Selected user IDs</option>
          </select>
          <input
            type="datetime-local"
            value={annSchedule}
            onChange={(e) => setAnnSchedule(e.target.value)}
            aria-label="Optional schedule time"
            className="min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-sm"
          />
          <button
            type="submit"
            disabled={sendingAnn}
            className="min-h-[42px] px-4 rounded-xl bg-[#E53935] hover:bg-[#c62828] disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
          >
            {sendingAnn ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>{annSchedule ? "Schedule" : "Send now"}</span>
          </button>
        </div>
        {annAudience === "selected" && (
          <input
            type="text"
            placeholder="Target user IDs (comma-separated UIDs)"
            value={annTargetUserIds}
            onChange={(e) => setAnnTargetUserIds(e.target.value)}
            required
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-sm"
          />
        )}
      </form>

      {/* Delivery History */}
      <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-3">
        <h3 className="text-sm font-black uppercase tracking-tight text-[#171717] dark:text-white">
          Recent Delivery History
        </h3>
        {history.length === 0 ? (
          <p className="text-xs text-[#525252] dark:text-neutral-400">
            No push notifications recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[#525252] dark:text-neutral-400 border-b border-[#E5E5E5] dark:border-neutral-800">
                <tr>
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Sent (FCM)</th>
                  <th className="py-2">Failed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5] dark:divide-neutral-800">
                {history.slice(0, 25).map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3 font-semibold text-[#171717] dark:text-white max-w-[200px] truncate">
                      {row.title}
                    </td>
                    <td className="py-2.5 pr-3 text-[#525252] dark:text-neutral-300 capitalize">
                      {row.category}
                    </td>
                    <td className="py-2.5 pr-3 capitalize">{row.status}</td>
                    <td className="py-2.5 pr-3 text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">
                      {row.delivered}
                    </td>
                    <td className="py-2.5 text-[#E53935] font-bold tabular-nums">{row.failed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Templates CRUD */}
      <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black uppercase tracking-tight text-[#171717] dark:text-white">
            Message Templates ({templates.length})
          </h3>
          {usingDefaults && (
            <span className="text-xs text-[#525252] dark:text-neutral-400">
              Built-in defaults
            </span>
          )}
        </div>

        <form
          onSubmit={handleSaveTemplate}
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pb-3 border-b border-[#E5E5E5] dark:border-neutral-800"
        >
          <select
            value={tplCategory}
            onChange={(e) => setTplCategory(e.target.value as TemplateRow["category"])}
            className="min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-xs"
          >
            <option value="workout">Workout</option>
            <option value="nutrition">Meal / Nutrition</option>
            <option value="hydration">Water / Hydration</option>
            <option value="cardio">Cardio</option>
            <option value="dailyHabit">Daily Habit</option>
            <option value="challenge">Challenge</option>
            <option value="progress">Progress</option>
            <option value="motivation">Motivation (legacy)</option>
            <option value="announcements">Announcements</option>
          </select>
          <input
            type="text"
            placeholder="Target path (e.g. /free-workout)"
            value={tplUrl}
            onChange={(e) => setTplUrl(e.target.value)}
            className="min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-xs"
          />
          <input
            type="text"
            placeholder="Template title"
            value={tplTitle}
            onChange={(e) => setTplTitle(e.target.value)}
            required
            className="min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-xs"
          />
          <input
            type="text"
            placeholder="Template body"
            value={tplBody}
            onChange={(e) => setTplBody(e.target.value)}
            required
            className="min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 text-xs"
          />
          <label className="flex items-center gap-2 text-xs text-[#171717] dark:text-neutral-200">
            <input
              type="checkbox"
              checked={tplPremium}
              onChange={(e) => setTplPremium(e.target.checked)}
            />
            <span>Premium members only</span>
          </label>
          <button
            type="submit"
            disabled={savingTpl}
            className="min-h-[40px] px-4 rounded-xl bg-[#171717] dark:bg-white text-white dark:text-black text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Template</span>
          </button>
        </form>

        <div className="space-y-2 max-h-72 overflow-y-auto">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-white/[0.04] border border-[#E5E5E5] dark:border-neutral-800 flex items-start justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#171717] dark:text-white truncate">
                  <span className="uppercase text-[10px] text-[#E53935] mr-1.5">
                    {tpl.category}
                  </span>
                  {tpl.title}
                </p>
                <p className="text-xs text-[#525252] dark:text-neutral-300 mt-0.5">{tpl.body}</p>
              </div>
              {!usingDefaults && (
                <button
                  type="button"
                  onClick={() => void handleDeleteTemplate(tpl.id)}
                  aria-label="Delete template"
                  className="p-1.5 text-[var(--text-muted)] dark:text-neutral-400 hover:text-[#E53935] cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
