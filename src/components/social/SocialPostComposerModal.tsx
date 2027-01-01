import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Dumbbell,
  Eye,
  Flame,
  ImagePlus,
  Loader2,
  Mic,
  PenLine,
  Plus,
  Send,
  Square,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { useApp, checkIsUserPremium, isEmailAdmin } from "../../context/AppContext";
import { hasPaidAccess } from "../../utils/accessControl";
import {
  createCommunityPost,
  deleteStorageMediaPath,
  updateCommunityPost,
  uploadCommunityMediaWithPath,
} from "../../services/communityService";
import {
  blobToNamedFile,
  generateVideoPoster,
  optimizeFeedImage,
} from "../../utils/mediaOptimizer";
import { AudioRecorderManager, AudioRecordingResult } from "../../utils/audioRecorder";
import { registerOverlayBackHandler } from "../../utils/backNavigation";
import {
  WORKOUT_TYPE_OPTIONS,
  validateAndNormalizeManualPRs,
  validateAndNormalizeManualStats,
  type ManualPRInput,
} from "../../utils/socialPostStats";
import { SocialPostCard } from "./SocialPostCard";
import type { CommunityCategory, CommunityPost } from "../../types";

export const OPEN_POST_COMPOSER_EVENT = "afh:open-post-composer";
export const POST_CREATED_EVENT = "afh:community-post-created";
export const POST_UPDATED_EVENT = "afh:community-post-updated";

export const COMMUNITY_CATEGORIES: CommunityCategory[] = [
  "Workout Result",
  "Progress Picture",
  "Transformation Story",
  "Achievement",
  "Challenge",
  "Nutrition & Fuel",
  "Form Check",
  "Motivation",
  "General Discussion",
];

interface MixedMediaItem {
  id: string;
  file?: File;
  url: string;
  type: "image" | "video";
  thumbUrl?: string;
  posterUrl?: string;
  storagePath?: string;
  isExisting?: boolean;
}

export interface OpenPostComposerDetail {
  postToEdit?: CommunityPost;
  initialMode?: "photo" | "video" | "audio" | "text";
}

interface SocialPostComposerModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  editPost?: CommunityPost | null;
  onPostCreated?: (post: CommunityPost) => void;
  onPostUpdated?: (post: CommunityPost) => void;
}

const MAX_MEDIA_ITEMS = 8;
const MAX_CAPTION_LEN = 1200;
const MAX_TITLE_LEN = 120;

export function SocialPostComposerModal({
  isOpen: controlledOpen,
  onClose: controlledClose,
  editPost: controlledEditPost,
  onPostCreated,
  onPostUpdated,
}: SocialPostComposerModalProps) {
  const { user, customChallenges } = useApp();

  const [eventOpen, setEventOpen] = useState(false);
  const [eventEditPost, setEventEditPost] = useState<CommunityPost | null>(null);

  const isOpen = controlledOpen !== undefined ? controlledOpen : eventOpen;
  const editingPost = controlledEditPost !== undefined ? controlledEditPost : eventEditPost;
  const isEditing = Boolean(editingPost);

  const [composerTab, setComposerTab] = useState<"edit" | "preview">("edit");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [workoutType, setWorkoutType] = useState<string>("Strength");
  const [category, setCategory] = useState<CommunityCategory>("Workout Result");
  const [selectedChallengeId, setSelectedChallengeId] = useState("");
  const [challengeDayNum, setChallengeDayNum] = useState<number | undefined>(undefined);

  // Manual workout stats (all optional, never auto-calculated)
  const [tonnageInput, setTonnageInput] = useState("");
  const [hoursInput, setHoursInput] = useState("");
  const [minutesInput, setMinutesInput] = useState("");
  const [caloriesInput, setCaloriesInput] = useState("");

  // Optional personal records
  const [prRows, setPrRows] = useState<ManualPRInput[]>([]);

  // Mixed media (up to 8 reorderable photos/videos)
  const [mediaItems, setMediaItems] = useState<MixedMediaItem[]>([]);
  const [removedStoragePaths, setRemovedStoragePaths] = useState<string[]>([]);

  // Audio voice note support
  const audioManagerRef = useRef<AudioRecorderManager | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [recordedAudio, setRecordedAudio] = useState<AudioRecordingResult | null>(null);
  const [existingAudioUrl, setExistingAudioUrl] = useState<string | null>(null);
  const [existingAudioDuration, setExistingAudioDuration] = useState<number | undefined>(undefined);

  const [submitting, setSubmitting] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [uploadPct, setUploadPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  const revokeAllTempBlobs = (items: MixedMediaItem[]) => {
    for (const it of items) {
      if (!it.isExisting && it.url.startsWith("blob:")) {
        try {
          URL.revokeObjectURL(it.url);
        } catch {}
      }
    }
  };

  const closeModal = () => {
    if (submitting) return;
    if (audioManagerRef.current && isRecording) {
      audioManagerRef.current.cancel();
      setIsRecording(false);
    }
    revokeAllTempBlobs(mediaItems);
    if (controlledClose) {
      controlledClose();
    } else {
      setEventOpen(false);
      setEventEditPost(null);
    }
  };

  // Register global opener event (paid members & admins only)
  useEffect(() => {
    const onOpen = (ev: Event) => {
      if (!user?.uid) {
        setErrorMsg("Please sign in to share a post.");
        return;
      }
      if (!hasPaidAccess(user)) {
        return;
      }
      const detail = (ev as CustomEvent<OpenPostComposerDetail>).detail;
      setEventEditPost(detail?.postToEdit || null);
      setEventOpen(true);
    };
    window.addEventListener(OPEN_POST_COMPOSER_EVENT, onOpen as EventListener);
    return () => window.removeEventListener(OPEN_POST_COMPOSER_EVENT, onOpen as EventListener);
  }, [user]);

  // Android/hardware back button support
  useEffect(() => {
    if (!isOpen) return;
    return registerOverlayBackHandler("social_post_composer", () => {
      if (composerTab === "preview") {
        setComposerTab("edit");
        return true;
      }
      closeModal();
      return true;
    });
  });

  // Reset or populate state when opened
  useEffect(() => {
    if (!isOpen) return;
    setComposerTab("edit");
    setErrorMsg(null);
    setUploadStatus("");
    setUploadPct(0);
    setRemovedStoragePaths([]);
    setRecordedAudio(null);

    if (editingPost) {
      setTitle(editingPost.title || "");
      setCaption(editingPost.content || "");
      setWorkoutType(editingPost.workoutType || "Strength");
      setCategory(editingPost.category || "Workout Result");
      setSelectedChallengeId(editingPost.challengeId || "");
      setChallengeDayNum(editingPost.challengeDayNumber);

      // Manual stats (pre-fill exactly as saved)
      const ms = editingPost.manualStats;
      if (ms) {
        setTonnageInput(ms.tonnageKg ? String(ms.tonnageKg) : "");
        const h =
          typeof ms.timeHours === "number"
            ? ms.timeHours
            : ms.totalMinutes
            ? Math.floor(ms.totalMinutes / 60)
            : 0;
        const m =
          typeof ms.timeMinutes === "number"
            ? ms.timeMinutes
            : ms.totalMinutes
            ? ms.totalMinutes % 60
            : 0;
        setHoursInput(h > 0 ? String(h) : "");
        setMinutesInput(m > 0 ? String(m) : "");
        setCaloriesInput(ms.calories ? String(Math.round(ms.calories)) : "");
      } else {
        setTonnageInput("");
        setHoursInput("");
        setMinutesInput("");
        setCaloriesInput("");
      }

      // Manual PRs
      if (Array.isArray(editingPost.manualPRs) && editingPost.manualPRs.length > 0) {
        setPrRows(
          editingPost.manualPRs.map((p) => ({
            exerciseName: p.exerciseName,
            oneRmKg: String(p.oneRmKg),
          }))
        );
      } else {
        setPrRows([]);
      }

      // Mixed media items
      const restored: MixedMediaItem[] = [];
      if (Array.isArray(editingPost.mediaItems) && editingPost.mediaItems.length > 0) {
        editingPost.mediaItems.forEach((m, i) => {
          if (m?.url) {
            restored.push({
              id: `existing_${i}_${m.url.slice(-8)}`,
              url: m.url,
              type: m.type === "video" ? "video" : "image",
              thumbUrl: m.thumbUrl,
              posterUrl: m.posterUrl,
              storagePath: editingPost.mediaPaths?.[i],
              isExisting: true,
            });
          }
        });
      } else if (Array.isArray(editingPost.mediaUrls) && editingPost.mediaUrls.length > 0) {
        editingPost.mediaUrls.forEach((u, i) => {
          if (u) {
            const isVid =
              /\.(mp4|webm|mov|m4v|3gp|ogg|ogv|mpeg)(\?|$)/i.test(u) ||
              /\/videos(%2F|\/)/i.test(u) ||
              u.startsWith("data:video/");
            restored.push({
              id: `existing_${i}`,
              url: u,
              type: isVid ? "video" : "image",
              storagePath: editingPost.mediaPaths?.[i],
              isExisting: true,
            });
          }
        });
      } else if (editingPost.imageUrl) {
        restored.push({
          id: "existing_0",
          url: editingPost.imageUrl,
          type: "image",
          storagePath: editingPost.mediaPaths?.[0],
          isExisting: true,
        });
      }
      if (editingPost.videoUrl && !restored.some((r) => r.url === editingPost.videoUrl)) {
        restored.push({
          id: "existing_vid",
          url: editingPost.videoUrl,
          type: "video",
          isExisting: true,
        });
      }
      setMediaItems(restored.slice(0, MAX_MEDIA_ITEMS));
      setExistingAudioUrl(editingPost.audioUrl || null);
      setExistingAudioDuration(editingPost.audioDurationSec);
    } else {
      setTitle("");
      setCaption("");
      setWorkoutType("Strength");
      setCategory("Workout Result");
      setSelectedChallengeId("");
      setChallengeDayNum(undefined);
      setTonnageInput("");
      setHoursInput("");
      setMinutesInput("");
      setCaloriesInput("");
      setPrRows([]);
      setMediaItems([]);
      setExistingAudioUrl(null);
      setExistingAudioDuration(undefined);

      // Apply optional post-workout prefill passed from PostWorkoutCheckInModal
      try {
        const rawPrefill = window.sessionStorage.getItem("afh_open_create_post_from_workout");
        if (rawPrefill) {
          const pre = JSON.parse(rawPrefill);
          window.sessionStorage.removeItem("afh_open_create_post_from_workout");
          if (pre.title) setTitle(String(pre.title));
          if (pre.captionHint) setCaption(String(pre.captionHint));
          if (pre.workoutType) setWorkoutType(String(pre.workoutType));
          if (pre.tonnageKg) setTonnageInput(String(pre.tonnageKg));
          if (pre.timeHours) setHoursInput(String(pre.timeHours));
          if (pre.timeMinutes !== undefined) setMinutesInput(String(pre.timeMinutes));
          if (Array.isArray(pre.personalRecords) && pre.personalRecords.length > 0) {
            setPrRows(
              pre.personalRecords.map((pr: any) => ({
                exerciseName: String(pr.exerciseName || ""),
                oneRmKg: String(pr.oneRmKg || ""),
              }))
            );
          }
        }
      } catch {}
    }
  }, [isOpen, editingPost]);

  const handleSelectFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    const remaining = MAX_MEDIA_ITEMS - mediaItems.length;
    if (remaining <= 0) {
      setErrorMsg(`You can attach up to ${MAX_MEDIA_ITEMS} photos or videos per post.`);
      return;
    }

    const toAdd: MixedMediaItem[] = [];
    for (const file of files.slice(0, remaining)) {
      const isVid = file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
      const isImg = file.type.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif|heic|heif)$/i.test(file.name);
      if (!isVid && !isImg) continue;
      if (isVid && file.size > 50 * 1024 * 1024) {
        setErrorMsg("Each video must be under 50 MB.");
        continue;
      }
      if (isImg && file.size > 25 * 1024 * 1024) {
        setErrorMsg("Each photo must be under 25 MB.");
        continue;
      }
      toAdd.push({
        id: `new_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        url: URL.createObjectURL(file),
        type: isVid ? "video" : "image",
      });
    }
    if (toAdd.length > 0) {
      setMediaItems((prev) => [...prev, ...toAdd].slice(0, MAX_MEDIA_ITEMS));
      setErrorMsg(null);
    }
  };

  const handleMoveMedia = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= mediaItems.length) return;
    setMediaItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleRemoveMedia = (index: number) => {
    const item = mediaItems[index];
    if (!item) return;
    if (item.isExisting && item.storagePath) {
      setRemovedStoragePaths((prev) => [...prev, item.storagePath!]);
    }
    if (!item.isExisting && item.url.startsWith("blob:")) {
      URL.revokeObjectURL(item.url);
    }
    setMediaItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAddPRRow = () => {
    if (prRows.length >= 10) return;
    setPrRows((prev) => [...prev, { exerciseName: "", oneRmKg: "" }]);
  };

  const handleUpdatePRRow = (idx: number, field: keyof ManualPRInput, val: string) => {
    const cleaned = field === "oneRmKg" ? val.replace(/[^0-9.]/g, "") : val;
    setPrRows((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: cleaned } : row)));
  };

  const handleRemovePRRow = (idx: number) => {
    setPrRows((prev) => prev.filter((_, i) => i !== idx));
  };

  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      setRecordingSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  const handleToggleRecord = async () => {
    if (isRecording) {
      try {
        const res = await audioManagerRef.current?.stop();
        if (res) setRecordedAudio(res);
      } catch (err: any) {
        setErrorMsg(err?.message || "Could not stop voice recording.");
      }
      setIsRecording(false);
      return;
    }

    try {
      const mgr = new AudioRecorderManager();
      audioManagerRef.current = mgr;
      await mgr.start();
      setRecordingSec(0);
      setRecordedAudio(null);
      setIsRecording(true);
      setErrorMsg(null);
    } catch (err: any) {
      setErrorMsg(err?.message || "Microphone access is required for voice notes.");
    }
  };

  const previewPost = useMemo<CommunityPost>(() => {
    const statsCheck = validateAndNormalizeManualStats({
      tonnageKg: tonnageInput,
      timeHours: hoursInput,
      timeMinutes: minutesInput,
      calories: caloriesInput,
    });
    const prCheck = validateAndNormalizeManualPRs(prRows);
    const isAdminUser = Boolean(user?.role === "admin" || (user?.email && isEmailAdmin(user.email)));
    const isPro = Boolean(user && checkIsUserPremium(user));

    return {
      id: editingPost?.id || "preview_post",
      userId: user?.uid || "preview_user",
      userDisplayName: user?.displayName || "Athlete",
      userUsername: user?.username || (user?.displayName || "athlete").toLowerCase().replace(/\s+/g, "_"),
      userPhotoUrl: user?.photoURL || undefined,
      userEmail: user?.email || "",
      authorVerified: isPro || isAdminUser,
      authorTier: isAdminUser ? "admin" : isPro ? "premium" : "free",
      authorBadgeTitle: isAdminUser ? "COACH" : isPro ? "PRO ATHLETE" : undefined,
      authorBadgeVariant: isAdminUser || isPro ? "gold" : "silver",
      title: title.trim() || undefined,
      content: caption.trim(),
      workoutType,
      category,
      mediaType: mediaItems.length > 0 ? mediaItems[0].type : recordedAudio || existingAudioUrl ? "audio" : "none",
      imageUrl: mediaItems.find((m) => m.type === "image")?.url,
      videoUrl: mediaItems.find((m) => m.type === "video")?.url,
      mediaUrls: mediaItems.map((m) => m.url),
      mediaItems: mediaItems.map((m) => ({ url: m.url, type: m.type })),
      audioUrl: recordedAudio?.previewUrl || existingAudioUrl || undefined,
      audioDurationSec: recordedAudio?.durationSec || existingAudioDuration,
      manualStats: statsCheck.ok ? statsCheck.stats : undefined,
      manualPRs: prCheck.ok && prCheck.prs.length > 0 ? prCheck.prs : undefined,
      likeCount: editingPost?.likeCount ?? 0,
      commentCount: editingPost?.commentCount ?? 0,
      likes: [],
      comments: [],
      status: "active",
      createdAt: editingPost?.createdAt || new Date().toISOString(),
    };
  }, [
    editingPost,
    user,
    title,
    caption,
    workoutType,
    category,
    mediaItems,
    recordedAudio,
    existingAudioUrl,
    existingAudioDuration,
    tonnageInput,
    hoursInput,
    minutesInput,
    caloriesInput,
    prRows,
  ]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) {
      setErrorMsg("Please sign in to publish a post.");
      return;
    }

    const statsRes = validateAndNormalizeManualStats({
      tonnageKg: tonnageInput,
      timeHours: hoursInput,
      timeMinutes: minutesInput,
      calories: caloriesInput,
    });
    if (!statsRes.ok) {
      setErrorMsg(statsRes.error || "Please check your workout stats values.");
      setComposerTab("edit");
      return;
    }

    const prRes = validateAndNormalizeManualPRs(prRows);
    if (!prRes.ok) {
      setErrorMsg(prRes.error || "Please check your personal record entries.");
      setComposerTab("edit");
      return;
    }

    const hasMedia = mediaItems.length > 0 || Boolean(recordedAudio || existingAudioUrl);
    if (!title.trim() && !caption.trim() && !hasMedia) {
      setErrorMsg("Add a title, caption, photo, video, or voice note before posting.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setUploadStatus("Preparing post...");
    setUploadPct(5);

    try {
      const targetPostId = editingPost?.id || `post_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      // Upload any newly selected media files with client-side compression + thumbnails/posters
      const uploadedItems: Array<{ url: string; type: "image" | "video"; thumbUrl?: string; posterUrl?: string }> = [];
      const uploadedPaths: string[] = [];
      const newCount = mediaItems.filter((m) => Boolean(m.file)).length;
      let doneNew = 0;

      for (const item of mediaItems) {
        if (item.isExisting || !item.file) {
          uploadedItems.push({
            url: item.url,
            type: item.type,
            ...(item.thumbUrl ? { thumbUrl: item.thumbUrl } : {}),
            ...(item.posterUrl ? { posterUrl: item.posterUrl } : {}),
          });
          if (item.storagePath) uploadedPaths.push(item.storagePath);
          continue;
        }

        let fileToUpload: File | Blob = item.file;
        let thumbUrl: string | undefined = item.thumbUrl;
        let posterUrl: string | undefined = item.posterUrl;

        if (item.type === "image") {
          setUploadStatus("Optimizing photo...");
          const optimized = await optimizeFeedImage(item.file);
          fileToUpload = blobToNamedFile(optimized.mainBlob, item.file.name, optimized.mainExt, optimized.mainMime);

          const res = await uploadCommunityMediaWithPath(
            fileToUpload,
            user.uid,
            targetPostId,
            "image",
            (pct, status) => {
              const overall = newCount > 0 ? Math.round(((doneNew + pct / 100) / newCount) * 80) : 50;
              setUploadPct(overall);
              setUploadStatus(status);
            }
          );
          if (res.path) uploadedPaths.push(res.path);

          if (optimized.thumbBlob) {
            try {
              const thumbFile = blobToNamedFile(
                optimized.thumbBlob,
                `${item.file.name}_thumb`,
                optimized.thumbExt,
                optimized.thumbMime
              );
              const thumbRes = await uploadCommunityMediaWithPath(thumbFile, user.uid, targetPostId, "image");
              thumbUrl = thumbRes.url;
              if (thumbRes.path) uploadedPaths.push(thumbRes.path);
            } catch {
              // Non-fatal: full optimized image still loads cleanly
            }
          }

          doneNew += 1;
          uploadedItems.push({
            url: res.url,
            type: "image",
            ...(thumbUrl ? { thumbUrl } : {}),
          });
        } else {
          // Video upload + lightweight poster frame thumbnail
          const res = await uploadCommunityMediaWithPath(
            item.file,
            user.uid,
            targetPostId,
            "video",
            (pct, status) => {
              const overall = newCount > 0 ? Math.round(((doneNew + pct / 100) / newCount) * 80) : 50;
              setUploadPct(overall);
              setUploadStatus(status);
            }
          );
          if (res.path) uploadedPaths.push(res.path);

          try {
            const poster = await generateVideoPoster(item.file);
            if (poster?.posterBlob) {
              const posterFile = blobToNamedFile(poster.posterBlob, `${item.file.name}_poster`, poster.posterExt, poster.posterMime);
              const posterRes = await uploadCommunityMediaWithPath(posterFile, user.uid, targetPostId, "image");
              posterUrl = posterRes.url;
              if (posterRes.path) uploadedPaths.push(posterRes.path);
            }
          } catch {
            // Non-fatal: video falls back to preload="metadata"
          }

          doneNew += 1;
          uploadedItems.push({
            url: res.url,
            type: "video",
            ...(posterUrl ? { posterUrl } : {}),
          });
        }
      }

      let audioUrl = existingAudioUrl || undefined;
      let audioDurationSec = existingAudioDuration;
      if (recordedAudio?.blob) {
        setUploadStatus("Uploading voice note...");
        const audioRes = await uploadCommunityMediaWithPath(
          recordedAudio.blob,
          user.uid,
          targetPostId,
          "audio"
        );
        audioUrl = audioRes.url;
        audioDurationSec = recordedAudio.durationSec;
        if (audioRes.path) uploadedPaths.push(audioRes.path);
      }

      const firstImage = uploadedItems.find((i) => i.type === "image")?.url;
      const firstVideo = uploadedItems.find((i) => i.type === "video")?.url;
      const primaryMediaType: "image" | "video" | "audio" | "none" =
        uploadedItems.length > 0
          ? uploadedItems[0].type
          : audioUrl
          ? "audio"
          : "none";

      const selectedCh = customChallenges.find((c) => c.id === selectedChallengeId);

      setUploadStatus(isEditing ? "Saving changes..." : "Publishing...");
      setUploadPct(92);

      if (isEditing && editingPost) {
        const updates = {
          title: title.trim() || undefined,
          workoutType,
          content: caption.trim(),
          category,
          mediaType: primaryMediaType,
          imageUrl: firstImage,
          videoUrl: firstVideo,
          mediaUrls: uploadedItems.map((i) => i.url),
          mediaItems: uploadedItems,
          mediaPaths: uploadedPaths,
          audioUrl,
          audioDurationSec,
          challengeId: selectedChallengeId || undefined,
          challengeTitle: selectedCh?.title || editingPost.challengeTitle,
          challengeDayNumber: challengeDayNum,
          manualStats: statsRes.stats,
          manualPRs: prRes.prs.length > 0 ? prRes.prs : undefined,
        };
        const saved = await updateCommunityPost(editingPost.id, user.uid, updates);
        await Promise.allSettled(removedStoragePaths.map((p) => deleteStorageMediaPath(p)));

        const updatedPost: CommunityPost = {
          ...editingPost,
          ...updates,
          ...saved,
        };
        onPostUpdated?.(updatedPost);
        window.dispatchEvent(new CustomEvent(POST_UPDATED_EVENT, { detail: updatedPost }));
      } else {
        const isAdminUser = Boolean(user.role === "admin" || (user.email && isEmailAdmin(user.email)));
        const isPro = Boolean(checkIsUserPremium(user));
        const created = await createCommunityPost({
          id: targetPostId,
          userId: user.uid,
          userDisplayName: user.displayName || "Athlete",
          userUsername: user.username || undefined,
          userPhotoUrl: user.photoURL || undefined,
          userEmail: user.email || "",
          authorVerified: isPro || isAdminUser,
          authorTier: isAdminUser ? "admin" : isPro ? "premium" : "free",
          title: title.trim() || undefined,
          workoutType,
          content: caption.trim(),
          category,
          mediaType: primaryMediaType,
          imageUrl: firstImage,
          videoUrl: firstVideo,
          mediaUrls: uploadedItems.map((i) => i.url),
          mediaItems: uploadedItems,
          mediaPaths: uploadedPaths,
          audioUrl,
          audioDurationSec,
          challengeId: selectedChallengeId || undefined,
          challengeTitle: selectedCh?.title || undefined,
          challengeDayNumber: challengeDayNum,
          manualStats: statsRes.stats,
          manualPRs: prRes.prs.length > 0 ? prRes.prs : undefined,
          likes: [],
          comments: [],
          visibility: "public",
        });
        onPostCreated?.(created);
        window.dispatchEvent(new CustomEvent(POST_CREATED_EVENT, { detail: created }));
      }

      setUploadPct(100);
      setUploadStatus("Done!");
      closeModal();
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not publish post. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[90] bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg max-h-[94dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#1E1E20] border border-white/10 text-white shadow-2xl overflow-hidden">
        {/* Top bar */}
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-black tracking-tight text-white">
              {isEditing ? "Edit Post & Stats" : "Create Post"}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 bg-[#121214] p-0.5 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => setComposerTab("edit")}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                composerTab === "edit" ? "bg-[#E10600] text-white" : "text-[#8E8E93] hover:text-white"
              }`}
            >
              <PenLine className="w-3 h-3" />
              <span>Write</span>
            </button>
            <button
              type="button"
              onClick={() => setComposerTab("preview")}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                composerTab === "preview" ? "bg-[#F5A623] text-black" : "text-[#8E8E93] hover:text-white"
              }`}
            >
              <Eye className="w-3 h-3" />
              <span>Preview</span>
            </button>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={closeModal}
            aria-label="Close composer"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-[#8E8E93] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto">
            {composerTab === "preview" ? (
              <div className="bg-[#0A0A0C] py-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93] text-center pb-2.5">
                  Live Feed Preview
                </p>
                <SocialPostCard
                  post={previewPost}
                  currentUserId={user?.uid}
                  isLiked={false}
                  isBookmarked={false}
                  isFollowingAuthor={false}
                  previewMode
                  onToggleLike={() => {}}
                  onOpenComments={() => {}}
                  onSharePost={() => {}}
                  onToggleBookmark={() => {}}
                  onEditPost={() => {}}
                  onDeletePost={() => {}}
                  onToggleFollow={() => {}}
                  onReportPost={() => {}}
                  onBlockAuthor={() => {}}
                  onOpenAuthorProfile={() => {}}
                />
              </div>
            ) : (
              <div className="p-4 space-y-4">
                {errorMsg && (
                  <div className="rounded-xl bg-[#E10600]/15 border border-[#E10600]/45 px-3 py-2.5 text-xs text-red-200 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E10600]" />
                      <span className="leading-relaxed">{errorMsg}</span>
                    </div>
                    {(mediaItems.some((m) => Boolean(m.file)) || Boolean(recordedAudio)) &&
                      (title.trim() || caption.trim()) &&
                      /403|permission|storage|upload/i.test(errorMsg) && (
                        <button
                          type="button"
                          onClick={() => {
                            revokeAllTempBlobs(mediaItems.filter((m) => !m.isExisting));
                            setMediaItems((prev) => prev.filter((m) => m.isExisting));
                            setRecordedAudio(null);
                            setErrorMsg(null);
                          }}
                          className="w-full min-h-[34px] rounded-lg bg-white/15 hover:bg-white/25 text-white font-bold text-[11px] cursor-pointer"
                        >
                          Remove pending media &amp; post text/stats now
                        </button>
                      )}
                  </div>
                )}

                {/* Media Picker + Reorderable Grid (up to 8 photos/videos) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                      Photos &amp; Videos ({mediaItems.length}/{MAX_MEDIA_ITEMS})
                    </span>
                    <button
                      type="button"
                      disabled={mediaItems.length >= MAX_MEDIA_ITEMS || submitting}
                      onClick={() => mediaInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 disabled:opacity-40 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-[#F5A623]" />
                      <span>Add Media</span>
                    </button>
                    <input
                      ref={mediaInputRef}
                      type="file"
                      multiple
                      accept="image/*,video/*"
                      onChange={handleSelectFiles}
                      className="hidden"
                    />
                  </div>

                  {mediaItems.length > 0 ? (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {mediaItems.map((item, idx) => (
                        <div
                          key={item.id}
                          className="relative aspect-[3/4] rounded-xl overflow-hidden bg-[#121214] border border-white/15 group"
                        >
                          {item.type === "video" ? (
                            <video
                              src={item.url}
                              muted
                              playsInline
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <img src={item.url} alt="" className="w-full h-full object-cover" />
                          )}

                          <span className="absolute top-1 left-1 w-5 h-5 rounded-full bg-black/75 text-white text-[10px] font-black flex items-center justify-center">
                            {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveMedia(idx)}
                            aria-label="Remove media"
                            className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 text-white hover:bg-[#E10600] flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>

                          {mediaItems.length > 1 && (
                            <div className="absolute inset-x-1 bottom-1 flex items-center justify-between gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoveMedia(idx, -1)}
                                aria-label="Move left"
                                className="w-6 h-6 rounded-full bg-black/75 text-white disabled:opacity-25 flex items-center justify-center cursor-pointer"
                              >
                                <ArrowLeft className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === mediaItems.length - 1}
                                onClick={() => handleMoveMedia(idx, 1)}
                                aria-label="Move right"
                                className="w-6 h-6 rounded-full bg-black/75 text-white disabled:opacity-25 flex items-center justify-center cursor-pointer"
                              >
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => mediaInputRef.current?.click()}
                      className="w-full py-6 rounded-2xl border border-dashed border-white/20 bg-[#141416] hover:border-[#F5A623]/60 text-center space-y-1 cursor-pointer transition"
                    >
                      <ImagePlus className="w-6 h-6 text-[#8E8E93] mx-auto" />
                      <p className="text-xs font-bold text-white">Tap to add up to 8 photos or videos</p>
                      <p className="text-[11px] text-[#8E8E93]">Reorder anytime before posting</p>
                    </button>
                  )}
                </div>

                {/* Title */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                    Post Title
                  </label>
                  <input
                    type="text"
                    maxLength={MAX_TITLE_LEN}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Heavy Upper Pull & Back Day"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#141416] border border-white/15 text-sm font-bold text-white placeholder-[#8E8E93] focus:outline-none focus:border-[#E10600]"
                  />
                </div>

                {/* Caption */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                      Caption
                    </label>
                    <span className="text-[10px] text-[#8E8E93] tabular-nums">
                      {caption.length}/{MAX_CAPTION_LEN}
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={MAX_CAPTION_LEN}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Share how the session went..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#141416] border border-white/15 text-sm text-white placeholder-[#8E8E93] focus:outline-none focus:border-[#E10600] resize-none"
                  />
                </div>

                {/* Workout Type + Feed Category */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                      Workout Type
                    </label>
                    <select
                      value={workoutType}
                      onChange={(e) => setWorkoutType(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[#141416] border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-[#E10600]"
                    >
                      {WORKOUT_TYPE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt} className="bg-[#1E1E20]">
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-[#8E8E93]">
                      Category
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as CommunityCategory)}
                      className="w-full h-10 px-3 rounded-xl bg-[#141416] border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-[#E10600]"
                    >
                      {COMMUNITY_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat} className="bg-[#1E1E20]">
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Manual Workout Stats (optional, never auto-calculated) */}
                <div className="rounded-2xl bg-[#141416] border border-white/10 p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                      <Dumbbell className="w-3.5 h-3.5 text-[#E10600]" />
                      <span>Workout Stats</span>
                    </span>
                    <span className="text-[10px] font-semibold text-[#8E8E93]">Optional · Manual</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93]">
                        Tonnage (kg)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="e.g., 12500.5"
                        value={tonnageInput}
                        onChange={(e) => setTonnageInput(e.target.value.replace(/[^0-9.]/g, ""))}
                        className="w-full h-10 px-3 rounded-xl bg-[#1E1E20] border border-white/15 text-sm font-bold text-white tabular-nums placeholder-[#8E8E93]/60 focus:outline-none focus:border-[#E10600]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] flex items-center gap-1">
                        <Flame className="w-3 h-3 text-[#E10600]" />
                        <span>Calories (kcal)</span>
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="e.g., 380"
                        value={caloriesInput}
                        onChange={(e) => setCaloriesInput(e.target.value.replace(/[^0-9]/g, ""))}
                        className="w-full h-10 px-3 rounded-xl bg-[#1E1E20] border border-white/15 text-sm font-bold text-white tabular-nums placeholder-[#8E8E93]/60 focus:outline-none focus:border-[#E10600]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] flex items-center gap-1">
                      <Clock className="w-3 h-3 text-[#8E8E93]" />
                      <span>Time</span>
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="relative">
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="0"
                          value={hoursInput}
                          onChange={(e) => setHoursInput(e.target.value.replace(/[^0-9]/g, ""))}
                          className="w-full h-10 pl-3 pr-10 rounded-xl bg-[#1E1E20] border border-white/15 text-sm font-bold text-white tabular-nums placeholder-[#8E8E93]/60 focus:outline-none focus:border-[#E10600]"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-[#8E8E93]">
                          hrs
                        </span>
                      </div>
                      <div className="relative">
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder="0"
                          value={minutesInput}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/[^0-9]/g, "");
                            if (digits === "" || Number(digits) <= 59) {
                              setMinutesInput(digits);
                            }
                          }}
                          className="w-full h-10 pl-3 pr-10 rounded-xl bg-[#1E1E20] border border-white/15 text-sm font-bold text-white tabular-nums placeholder-[#8E8E93]/60 focus:outline-none focus:border-[#E10600]"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-[#8E8E93]">
                          min
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Optional Personal Records */}
                <div className="rounded-2xl bg-[#141416] border border-[#F5A623]/25 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-[#F5A623] flex items-center gap-1.5">
                      <Trophy className="w-3.5 h-3.5" />
                      <span>Personal Records</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleAddPRRow}
                      className="px-2.5 py-1 rounded-lg bg-[#F5A623]/15 hover:bg-[#F5A623]/25 border border-[#F5A623]/35 text-[11px] font-bold text-[#F5A623] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{prRows.length === 0 ? "Add PR" : "Add another PR"}</span>
                    </button>
                  </div>

                  {prRows.length === 0 ? (
                    <p className="text-[11px] text-[#8E8E93]">
                      Highlight an exercise PR and 1RM weight over your photo (optional).
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {prRows.map((row, idx) => (
                        <div key={idx} className="grid grid-cols-[1fr_92px_28px] gap-2 items-center">
                          <input
                            type="text"
                            placeholder="Exercise (e.g., Squat)"
                            value={row.exerciseName}
                            onChange={(e) => handleUpdatePRRow(idx, "exerciseName", e.target.value)}
                            className="w-full h-9 px-3 rounded-xl bg-[#1E1E20] border border-white/15 text-xs font-bold text-white placeholder-[#8E8E93]/60 focus:outline-none focus:border-[#F5A623]"
                          />
                          <div className="relative">
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="1RM"
                              value={row.oneRmKg}
                              onChange={(e) => handleUpdatePRRow(idx, "oneRmKg", e.target.value)}
                              className="w-full h-9 pl-2.5 pr-7 rounded-xl bg-[#1E1E20] border border-white/15 text-xs font-bold text-[#F5A623] tabular-nums placeholder-[#8E8E93]/60 focus:outline-none focus:border-[#F5A623]"
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-[#8E8E93]">
                              kg
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemovePRRow(idx)}
                            aria-label="Remove PR"
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8E8E93] hover:text-[#E10600] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Optional Voice Note */}
                <div className="flex items-center justify-between rounded-2xl bg-[#141416] border border-white/10 px-3.5 py-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <Mic className="w-4 h-4 text-[#E10600]" />
                    <span>
                      {isRecording
                        ? `Recording ${recordingSec}s...`
                        : recordedAudio || existingAudioUrl
                        ? "Voice note attached"
                        : "Add voice note (optional)"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(recordedAudio || existingAudioUrl) && !isRecording && (
                      <button
                        type="button"
                        onClick={() => {
                          setRecordedAudio(null);
                          setExistingAudioUrl(null);
                          setExistingAudioDuration(undefined);
                        }}
                        className="px-2 py-1 rounded-lg text-[11px] font-bold text-[#E10600] cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleToggleRecord()}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                        isRecording ? "bg-[#E10600] text-white" : "bg-white/10 text-white"
                      }`}
                    >
                      {isRecording ? <Square className="w-3 h-3 fill-current" /> : <Mic className="w-3 h-3" />}
                      <span>{isRecording ? "Stop" : "Record"}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Sticky footer submit */}
          <div className="px-4 py-3 border-t border-white/10 bg-[#18181A] space-y-2 shrink-0">
            {submitting && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#8E8E93]">
                  <span>{uploadStatus || "Saving..."}</span>
                  <span className="tabular-nums">{uploadPct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#E10600] transition-all duration-200"
                    style={{ width: `${Math.max(5, uploadPct)}%` }}
                  />
                </div>
              </div>
            )}
            <div className="flex items-center gap-2">
              {composerTab === "edit" && (
                <button
                  type="button"
                  onClick={() => setComposerTab("preview")}
                  className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-[#F5A623]" />
                  <span>Preview</span>
                </button>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 min-h-[44px] px-5 rounded-xl bg-[#E10600] hover:bg-[#c50500] disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : uploadPct === 100 ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>{isEditing ? "Save Changes" : "Publish Post"}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default SocialPostComposerModal;
