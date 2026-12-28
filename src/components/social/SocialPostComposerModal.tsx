import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Mic,
  Pause,
  Play,
  Send,
  Square,
  Trophy,
  Video as VideoIcon,
  X,
} from "lucide-react";
import { useApp, checkIsUserPremium, isEmailAdmin } from "../../context/AppContext";
import {
  createCommunityPost,
  deleteStorageMediaPath,
  updateCommunityPost,
  uploadCommunityMediaWithPath,
} from "../../services/communityService";
import { AudioRecorderManager, AudioRecordingResult } from "../../utils/audioRecorder";
import { registerOverlayBackHandler } from "../../utils/backNavigation";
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

interface SelectedImageItem {
  id: string;
  file?: File;
  url: string;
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

const MAX_CAPTION_LEN = 1200;
const MAX_PHOTOS = 6;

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

  const [caption, setCaption] = useState("");
  const [category, setCategory] = useState<CommunityCategory>("Workout Result");
  const [selectedChallengeId, setSelectedChallengeId] = useState("");
  const [challengeDayNum, setChallengeDayNum] = useState<number | undefined>(undefined);

  // Media state
  const [selectedImages, setSelectedImages] = useState<SelectedImageItem[]>([]);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string>("");
  const [existingVideoPath, setExistingVideoPath] = useState<string | undefined>(undefined);

  const [audioResult, setAudioResult] = useState<AudioRecordingResult | null>(null);
  const [existingAudioUrl, setExistingAudioUrl] = useState<string>("");
  const [existingAudioDuration, setExistingAudioDuration] = useState<number | undefined>(undefined);
  const [existingAudioPath, setExistingAudioPath] = useState<string | undefined>(undefined);
  const [removedPathsOnEdit, setRemovedPathsOnEdit] = useState<string[]>([]);

  // Voice recorder state
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const recorderRef = useRef<AudioRecorderManager | null>(null);

  // Submission & upload state
  const [submitting, setSubmitting] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadStatus, setUploadStatus] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  // Subscribe to global composer launch event (triggered from bottom bar + button or feed shortcuts)
  useEffect(() => {
    if (controlledOpen !== undefined) return;
    const handleOpen = (e: Event) => {
      const detail = (e as CustomEvent<OpenPostComposerDetail>).detail || {};
      setEventEditPost(detail.postToEdit || null);
      setEventOpen(true);

      if (detail.initialMode === "photo") {
        window.setTimeout(() => photoInputRef.current?.click(), 180);
      } else if (detail.initialMode === "video") {
        window.setTimeout(() => videoInputRef.current?.click(), 180);
      }
    };
    window.addEventListener(OPEN_POST_COMPOSER_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_POST_COMPOSER_EVENT, handleOpen);
  }, [controlledOpen]);

  // Populate fields when opening in Edit or Create mode
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setUploadPct(0);
    setUploadStatus("");
    setRemovedPathsOnEdit([]);

    if (editingPost) {
      setCaption(editingPost.content || "");
      setCategory(editingPost.category || "Workout Result");
      setSelectedChallengeId(editingPost.challengeId || "");
      setChallengeDayNum(editingPost.challengeDayNumber);

      const urls =
        Array.isArray(editingPost.mediaUrls) && editingPost.mediaUrls.length > 0
          ? editingPost.mediaUrls
          : editingPost.imageUrl
          ? [editingPost.imageUrl]
          : [];
      const paths = Array.isArray(editingPost.mediaPaths) ? editingPost.mediaPaths : [];

      setSelectedImages(
        urls.map((url, idx) => ({
          id: `existing_${idx}`,
          url,
          storagePath: paths[idx],
          isExisting: true,
        }))
      );
      setVideoFile(null);
      setVideoPreviewUrl(editingPost.videoUrl || "");
      setExistingVideoPath(editingPost.videoUrl ? paths[0] : undefined);
      setAudioResult(null);
      setExistingAudioUrl(editingPost.audioUrl || "");
      setExistingAudioDuration(editingPost.audioDurationSec);
      setExistingAudioPath(editingPost.audioUrl ? paths[0] : undefined);
    } else {
      setCaption("");
      setCategory("Workout Result");
      setSelectedChallengeId("");
      setChallengeDayNum(undefined);
      setSelectedImages([]);
      setVideoFile(null);
      setVideoPreviewUrl("");
      setExistingVideoPath(undefined);
      setAudioResult(null);
      setExistingAudioUrl("");
      setExistingAudioDuration(undefined);
      setExistingAudioPath(undefined);
    }
  }, [isOpen, editingPost]);

  // Register back overlay handler
  useEffect(() => {
    if (!isOpen) return;
    return registerOverlayBackHandler("social-post-composer", () => {
      if (!submitting) {
        handleClose();
      }
      return true;
    });
  }, [isOpen, submitting]);

  // Cleanup recorder if closed while recording
  useEffect(() => {
    if (!isOpen && isRecording) {
      recorderRef.current?.cancel();
      setIsRecording(false);
      setIsPaused(false);
      setRecordingSec(0);
    }
  }, [isOpen, isRecording]);

  const handleClose = () => {
    if (submitting) return;
    if (isRecording) {
      recorderRef.current?.cancel();
      setIsRecording(false);
      setIsPaused(false);
      setRecordingSec(0);
    }
    selectedImages.forEach((img) => {
      if (!img.isExisting && img.url.startsWith("blob:")) {
        try {
          URL.revokeObjectURL(img.url);
        } catch {}
      }
    });
    if (videoFile && videoPreviewUrl.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(videoPreviewUrl);
      } catch {}
    }
    if (audioResult?.previewUrl?.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(audioResult.previewUrl);
      } catch {}
    }

    if (controlledClose) {
      controlledClose();
    } else {
      setEventOpen(false);
      setEventEditPost(null);
    }
  };

  const hasAnyMedia = useMemo(() => {
    return (
      selectedImages.length > 0 ||
      Boolean(videoFile || videoPreviewUrl) ||
      Boolean(audioResult || existingAudioUrl)
    );
  }, [selectedImages.length, videoFile, videoPreviewUrl, audioResult, existingAudioUrl]);

  const canPublish = useMemo(() => {
    const hasContent = caption.trim().length > 0 || hasAnyMedia;
    return Boolean(user) && hasContent && !submitting && !isRecording;
  }, [user, caption, hasAnyMedia, submitting, isRecording]);

  const handlePickPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    setErrorMsg(null);
    // Mutual exclusion with video / audio to keep post presentation clean
    if (videoFile || videoPreviewUrl) {
      if (videoPreviewUrl.startsWith("blob:")) URL.revokeObjectURL(videoPreviewUrl);
      if (existingVideoPath) setRemovedPathsOnEdit((p) => [...p, existingVideoPath]);
      setVideoFile(null);
      setVideoPreviewUrl("");
      setExistingVideoPath(undefined);
    }
    if (audioResult || existingAudioUrl) {
      if (audioResult?.previewUrl?.startsWith("blob:")) URL.revokeObjectURL(audioResult.previewUrl);
      if (existingAudioPath) setRemovedPathsOnEdit((p) => [...p, existingAudioPath]);
      setAudioResult(null);
      setExistingAudioUrl("");
      setExistingAudioPath(undefined);
    }

    const remainingSlots = MAX_PHOTOS - selectedImages.length;
    if (remainingSlots <= 0) {
      setErrorMsg(`You can attach up to ${MAX_PHOTOS} photos per post.`);
      return;
    }

    const allowedImageExts = new Set(["jpg", "jpeg", "png", "webp", "gif", "heic", "heif"]);
    const allowedImageMimes = new Set([
      "image/jpeg",
      "image/jpg",
      "image/pjpeg",
      "image/png",
      "image/x-png",
      "image/webp",
      "image/gif",
      "image/heic",
      "image/heif",
    ]);

    const validToAdd: SelectedImageItem[] = [];
    for (const file of files.slice(0, remainingSlots)) {
      if (!file || file.size <= 0) {
        setErrorMsg(`"${file?.name || "Selected photo"}" appears empty. Please select another image.`);
        continue;
      }
      if (file.size > 25 * 1024 * 1024) {
        setErrorMsg(`"${file.name}" exceeds the 25MB photo limit.`);
        continue;
      }
      const ext = (file.name?.split(".").pop() || "").toLowerCase();
      const rawMime = String(file.type || "").split(";")[0].trim().toLowerCase();
      if (rawMime && !allowedImageMimes.has(rawMime) && !rawMime.startsWith("image/")) {
        setErrorMsg(`"${file.name}" is not a supported image format. Use JPG, JPEG, PNG, or WEBP.`);
        continue;
      }
      if (!rawMime && ext && !allowedImageExts.has(ext)) {
        setErrorMsg(`"${file.name}" is not a supported image format. Use JPG, JPEG, PNG, or WEBP.`);
        continue;
      }

      const normalizedMime =
        rawMime === "image/jpg" || rawMime === "image/pjpeg"
          ? "image/jpeg"
          : rawMime === "image/x-png"
          ? "image/png"
          : rawMime || (ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg");

      // Snapshot raw bytes eagerly so Android/iOS photo pickers cannot invalidate the File handle before Publish
      let stableFile: File = file;
      try {
        const bytes = await file.arrayBuffer();
        if (bytes.byteLength > 0) {
          stableFile = new File([bytes], file.name || `photo_${Date.now()}.jpg`, {
            type: normalizedMime,
            lastModified: Date.now(),
          });
        }
      } catch {
        // Keep original File handle if immediate read isn't available yet
      }

      validToAdd.push({
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        file: stableFile,
        url: URL.createObjectURL(stableFile),
        isExisting: false,
      });
    }
    if (validToAdd.length > 0) {
      setSelectedImages((prev) => [...prev, ...validToAdd]);
    }
  };

  const handleRemoveImage = (id: string) => {
    setSelectedImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        if (!target.isExisting && target.url.startsWith("blob:")) {
          try {
            URL.revokeObjectURL(target.url);
          } catch {}
        }
        if (target.isExisting && target.storagePath) {
          setRemovedPathsOnEdit((p) => [...p, target.storagePath!]);
        }
      }
      return prev.filter((i) => i.id !== id);
    });
  };

  const handlePickVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErrorMsg(null);

    if (file.size > 50 * 1024 * 1024) {
      setErrorMsg("Short video limit is 50MB. Please choose a shorter or compressed clip.");
      return;
    }

    // Clear photos/audio
    selectedImages.forEach((img) => {
      if (!img.isExisting && img.url.startsWith("blob:")) URL.revokeObjectURL(img.url);
      if (img.isExisting && img.storagePath) setRemovedPathsOnEdit((p) => [...p, img.storagePath!]);
    });
    setSelectedImages([]);
    if (audioResult || existingAudioUrl) {
      if (audioResult?.previewUrl?.startsWith("blob:")) URL.revokeObjectURL(audioResult.previewUrl);
      if (existingAudioPath) setRemovedPathsOnEdit((p) => [...p, existingAudioPath]);
      setAudioResult(null);
      setExistingAudioUrl("");
      setExistingAudioPath(undefined);
    }

    if (videoFile && videoPreviewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(videoPreviewUrl);
    }
    setVideoFile(file);
    setVideoPreviewUrl(URL.createObjectURL(file));
    setExistingVideoPath(undefined);
  };

  const handleRemoveVideo = () => {
    if (videoFile && videoPreviewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(videoPreviewUrl);
    }
    if (existingVideoPath) {
      setRemovedPathsOnEdit((p) => [...p, existingVideoPath]);
    }
    setVideoFile(null);
    setVideoPreviewUrl("");
    setExistingVideoPath(undefined);
  };

  const handleStartVoiceRecording = async () => {
    setErrorMsg(null);
    // Clear photos/video
    selectedImages.forEach((img) => {
      if (!img.isExisting && img.url.startsWith("blob:")) URL.revokeObjectURL(img.url);
      if (img.isExisting && img.storagePath) setRemovedPathsOnEdit((p) => [...p, img.storagePath!]);
    });
    setSelectedImages([]);
    if (videoFile || videoPreviewUrl) {
      handleRemoveVideo();
    }

    try {
      const mgr = new AudioRecorderManager();
      mgr.onTimeUpdate = (sec) => setRecordingSec(sec);
      mgr.onVolumeChange = (level) => setAudioLevel(level);
      recorderRef.current = mgr;
      setIsRecording(true);
      setIsPaused(false);
      setRecordingSec(0);
      await mgr.start();
    } catch (err: any) {
      setIsRecording(false);
      setErrorMsg(err?.message || "Microphone access is required to record a voice note.");
    }
  };

  const handleStopVoiceRecording = async () => {
    if (!recorderRef.current) return;
    try {
      const result = await recorderRef.current.stop();
      setIsRecording(false);
      setIsPaused(false);
      setAudioLevel(0);
      if (result) {
        setAudioResult(result);
        setExistingAudioUrl("");
      }
    } catch {
      setIsRecording(false);
    }
  };

  const handleTogglePauseVoice = () => {
    if (!recorderRef.current) return;
    if (isPaused) {
      recorderRef.current.resume();
      setIsPaused(false);
    } else {
      recorderRef.current.pause();
      setIsPaused(true);
    }
  };

  const handleRemoveVoice = () => {
    if (audioResult?.previewUrl?.startsWith("blob:")) {
      URL.revokeObjectURL(audioResult.previewUrl);
    }
    if (existingAudioPath) {
      setRemovedPathsOnEdit((p) => [...p, existingAudioPath]);
    }
    setAudioResult(null);
    setExistingAudioUrl("");
    setExistingAudioDuration(undefined);
    setExistingAudioPath(undefined);
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setErrorMsg("Please sign in before publishing.");
      return;
    }
    if (!canPublish || submitLockRef.current) return;

    submitLockRef.current = true;
    setSubmitting(true);
    setErrorMsg(null);
    setUploadPct(4);
    setUploadStatus("Preparing your post...");

    const postId = editingPost?.id || `post_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    try {
      let finalMediaType: "image" | "video" | "audio" | "none" = "none";
      const finalMediaUrls: string[] = [];
      const finalMediaPaths: string[] = [];
      let finalVideoUrl: string | undefined = undefined;
      let finalAudioUrl: string | undefined = undefined;
      let finalAudioDuration: number | undefined = undefined;

      // 1. Upload photos
      if (selectedImages.length > 0) {
        finalMediaType = "image";
        const newImagesCount = selectedImages.filter((i) => !i.isExisting && i.file).length;
        let uploadedCount = 0;

        for (const item of selectedImages) {
          if (item.isExisting) {
            finalMediaUrls.push(item.url);
            if (item.storagePath) finalMediaPaths.push(item.storagePath);
          } else if (item.file) {
            const idx = uploadedCount;
            const res = await uploadCommunityMediaWithPath(
              item.file,
              user.uid,
              postId,
              "image",
              (pct, st) => {
                const overall = Math.round(((idx + pct / 100) / Math.max(1, newImagesCount)) * 90);
                setUploadPct(Math.max(5, overall));
                setUploadStatus(
                  newImagesCount > 1
                    ? `Uploading photo ${idx + 1} of ${newImagesCount} (${pct}%)...`
                    : st
                );
              }
            );
            finalMediaUrls.push(res.url);
            finalMediaPaths.push(res.path);
            uploadedCount += 1;
          }
        }
      } else if (videoFile) {
        finalMediaType = "video";
        const res = await uploadCommunityMediaWithPath(
          videoFile,
          user.uid,
          postId,
          "video",
          (pct, st) => {
            setUploadPct(Math.max(5, Math.round(pct * 0.92)));
            setUploadStatus(st);
          }
        );
        finalVideoUrl = res.url;
        finalMediaPaths.push(res.path);
      } else if (videoPreviewUrl) {
        finalMediaType = "video";
        finalVideoUrl = videoPreviewUrl;
        if (existingVideoPath) finalMediaPaths.push(existingVideoPath);
      } else if (audioResult) {
        finalMediaType = "audio";
        const res = await uploadCommunityMediaWithPath(
          audioResult.blob,
          user.uid,
          postId,
          "audio",
          (pct, st) => {
            setUploadPct(Math.max(5, Math.round(pct * 0.92)));
            setUploadStatus(st);
          }
        );
        finalAudioUrl = res.url;
        finalAudioDuration = audioResult.durationSec;
        finalMediaPaths.push(res.path);
      } else if (existingAudioUrl) {
        finalMediaType = "audio";
        finalAudioUrl = existingAudioUrl;
        finalAudioDuration = existingAudioDuration;
        if (existingAudioPath) finalMediaPaths.push(existingAudioPath);
      }

      setUploadPct(95);
      setUploadStatus(isEditing ? "Saving post changes..." : "Publishing to feed...");

      const matchedChallenge = (customChallenges || []).find((c) => c.id === selectedChallengeId);
      const isVerifiedAuthor = Boolean(
        checkIsUserPremium(user) || user.role === "admin" || (user.email && isEmailAdmin(user.email))
      );
      const tierLabel = user.role === "admin" ? "admin" : checkIsUserPremium(user) ? "premium" : "free";

      if (isEditing && editingPost) {
        // Delete any media removed during editing
        if (removedPathsOnEdit.length > 0) {
          await Promise.all(removedPathsOnEdit.map((p) => deleteStorageMediaPath(p)));
        }

        const updatedPatch = await updateCommunityPost(editingPost.id, user.uid, {
          content: caption.trim(),
          category,
          mediaType: finalMediaType,
          imageUrl: finalMediaUrls[0] || "",
          mediaUrls: finalMediaUrls,
          mediaPaths: finalMediaPaths,
          videoUrl: finalVideoUrl || "",
          audioUrl: finalAudioUrl || "",
          audioDurationSec: finalAudioDuration,
          challengeId: selectedChallengeId || "",
          challengeTitle: matchedChallenge?.title || "",
          challengeDayNumber: challengeDayNum,
        });

        const mergedPost: CommunityPost = {
          ...editingPost,
          ...updatedPatch,
          content: caption.trim(),
          category,
          mediaType: finalMediaType,
          imageUrl: finalMediaUrls[0],
          mediaUrls: finalMediaUrls,
          mediaPaths: finalMediaPaths,
          videoUrl: finalVideoUrl,
          audioUrl: finalAudioUrl,
          audioDurationSec: finalAudioDuration,
          challengeId: selectedChallengeId || undefined,
          challengeTitle: matchedChallenge?.title || undefined,
          challengeDayNumber: challengeDayNum,
          isEdited: true,
        };

        window.dispatchEvent(new CustomEvent(POST_UPDATED_EVENT, { detail: { post: mergedPost } }));
        onPostUpdated?.(mergedPost);
      } else {
        const created = await createCommunityPost({
          id: postId,
          userId: user.uid,
          userDisplayName: user.displayName || user.username || "Athlete",
          ...(user.username ? { userUsername: user.username } : {}),
          ...(user.photoURL ? { userPhotoUrl: user.photoURL } : {}),
          userEmail: user.email || "",
          authorVerified: isVerifiedAuthor,
          authorTier: tierLabel,
          content: caption.trim(),
          category,
          mediaType: finalMediaType,
          ...(finalMediaUrls[0] ? { imageUrl: finalMediaUrls[0] } : {}),
          ...(finalMediaUrls.length > 0 ? { mediaUrls: finalMediaUrls } : {}),
          ...(finalMediaPaths.length > 0 ? { mediaPaths: finalMediaPaths } : {}),
          ...(finalVideoUrl ? { videoUrl: finalVideoUrl } : {}),
          ...(finalAudioUrl ? { audioUrl: finalAudioUrl } : {}),
          ...(typeof finalAudioDuration === "number" ? { audioDurationSec: finalAudioDuration } : {}),
          ...(selectedChallengeId ? { challengeId: selectedChallengeId } : {}),
          ...(matchedChallenge?.title ? { challengeTitle: matchedChallenge.title } : {}),
          ...(challengeDayNum ? { challengeDayNumber: challengeDayNum } : {}),
          likes: [],
          comments: [],
        });

        window.dispatchEvent(new CustomEvent(POST_CREATED_EVENT, { detail: { post: created } }));
        onPostCreated?.(created);
      }

      setUploadPct(100);
      submitLockRef.current = false;
      setSubmitting(false);

      // Force clean close
      if (controlledClose) {
        controlledClose();
      } else {
        setEventOpen(false);
        setEventEditPost(null);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to publish post. Please try again.");
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const userInitial = (user?.displayName || user?.username || "A").charAt(0).toUpperCase();
  const displayHandle = user?.username ? `@${user.username}` : user?.displayName || "Athlete";

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
      onClick={() => {
        if (!submitting) handleClose();
      }}
      data-no-tab-swipe="true"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? "Edit Post" : "Create Post"}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[92dvh] bg-[var(--surface)] text-[var(--fg)] border-t sm:border border-[var(--line)] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-smooth-in"
        style={{
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        {/* Drag Indicator (mobile) + Header */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-10 h-1 rounded-full bg-[var(--line)]" />
        </div>

        <header className="px-4 sm:px-5 py-3 border-b border-[var(--line)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {user?.photoURL ? (
              <img
                src={user.photoURL}
                alt={displayHandle}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border border-[var(--line)] shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-[var(--primary)] text-white font-black text-xs flex items-center justify-center shrink-0">
                {userInitial}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-black uppercase tracking-tight text-[var(--fg)] truncate">
                {isEditing ? "Edit Post" : "Create Post"}
              </h2>
              <p className="text-[11px] font-medium text-[var(--fg-muted)] truncate">
                {displayHandle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            aria-label="Close composer"
            className="w-10 h-10 rounded-full bg-[var(--surface-2)] hover:bg-[var(--line)] text-[var(--fg-muted)] hover:text-[var(--fg)] flex items-center justify-center transition cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
            {/* Error Banner */}
            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-2xl bg-red-500/10 border border-red-500/35 text-red-600 dark:text-red-300 text-xs font-semibold flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="flex-1 leading-snug">{errorMsg}</span>
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="text-current opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Caption Input */}
            <div className="space-y-1.5">
              <label htmlFor="social-post-caption" className="sr-only">
                Post caption
              </label>
              <textarea
                id="social-post-caption"
                rows={4}
                maxLength={MAX_CAPTION_LEN}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                disabled={submitting}
                placeholder="Share a workout win, PR, progress update, or nutrition tip..."
                className="w-full min-h-[112px] p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] focus:border-[var(--primary)] focus:outline-none text-sm leading-relaxed text-[var(--fg)] placeholder:text-[var(--fg-muted)] resize-none"
              />
              <div className="flex items-center justify-between text-[11px] text-[var(--fg-muted)] px-1">
                <span>Photos, short videos &amp; voice notes supported</span>
                <span className="font-mono tabular-nums">
                  {caption.length}/{MAX_CAPTION_LEN}
                </span>
              </div>
            </div>

            {/* Category & Challenge Linking */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="social-post-category"
                  className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)] block"
                >
                  Category
                </label>
                <select
                  id="social-post-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CommunityCategory)}
                  disabled={submitting}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-semibold text-[var(--fg)] focus:border-[var(--primary)] focus:outline-none"
                >
                  {COMMUNITY_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="social-post-challenge"
                  className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)] flex items-center gap-1"
                >
                  <Trophy className="w-3 h-3 text-amber-500" />
                  <span>Link Challenge (Optional)</span>
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="social-post-challenge"
                    value={selectedChallengeId}
                    onChange={(e) => setSelectedChallengeId(e.target.value)}
                    disabled={submitting}
                    className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-semibold text-[var(--fg)] focus:border-[var(--primary)] focus:outline-none"
                  >
                    <option value="">None</option>
                    {(customChallenges || []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                  {selectedChallengeId && (
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={challengeDayNum ?? ""}
                      onChange={(e) =>
                        setChallengeDayNum(e.target.value ? Math.max(1, Number(e.target.value)) : undefined)
                      }
                      placeholder="Day"
                      aria-label="Challenge day number"
                      disabled={submitting}
                      className="w-[70px] min-h-[44px] px-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-mono font-bold text-center text-[var(--fg)]"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Attachment Action Buttons */}
            <div className="space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)] block">
                Add Media
              </span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={submitting || isRecording || selectedImages.length >= MAX_PHOTOS}
                  className="min-h-[46px] px-2 py-2 rounded-2xl bg-[var(--surface-2)] hover:bg-[var(--primary)]/10 border border-[var(--line)] hover:border-[var(--primary)]/40 text-xs font-bold text-[var(--fg)] flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-45"
                >
                  <ImagePlus className="w-4 h-4 text-[var(--primary)] shrink-0" />
                  <span className="truncate">
                    Photos{selectedImages.length > 0 ? ` (${selectedImages.length})` : ""}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  disabled={submitting || isRecording}
                  className="min-h-[46px] px-2 py-2 rounded-2xl bg-[var(--surface-2)] hover:bg-[var(--primary)]/10 border border-[var(--line)] hover:border-[var(--primary)]/40 text-xs font-bold text-[var(--fg)] flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-45"
                >
                  <VideoIcon className="w-4 h-4 text-sky-500 shrink-0" />
                  <span className="truncate">Video</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (isRecording) {
                      void handleStopVoiceRecording();
                    } else {
                      void handleStartVoiceRecording();
                    }
                  }}
                  disabled={submitting}
                  className={`min-h-[46px] px-2 py-2 rounded-2xl border text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-45 ${
                    isRecording
                      ? "bg-[#E10600] text-white border-[#E10600] animate-pulse"
                      : "bg-[var(--surface-2)] hover:bg-[var(--primary)]/10 border-[var(--line)] hover:border-[var(--primary)]/40 text-[var(--fg)]"
                  }`}
                >
                  <Mic className={`w-4 h-4 shrink-0 ${isRecording ? "text-white" : "text-amber-500"}`} />
                  <span className="truncate">{isRecording ? "Stop" : "Voice"}</span>
                </button>
              </div>

              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp,image/*"
                multiple
                onChange={handlePickPhotos}
                className="hidden"
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                onChange={handlePickVideo}
                className="hidden"
              />
            </div>

            {/* Voice Recording Live Controls */}
            {isRecording && (
              <div className="p-3.5 rounded-2xl bg-[#E10600]/10 border border-[#E10600]/35 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#E10600] animate-ping shrink-0" />
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-[var(--fg)] block">
                      {isPaused ? "Recording Paused" : "Recording Voice Note..."}
                    </span>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="font-mono text-xs font-black text-[#E10600] tabular-nums">
                        {formatTimer(recordingSec)} / 3:00
                      </span>
                      <div className="w-20 h-1.5 rounded-full bg-black/15 dark:bg-white/15 overflow-hidden">
                        <div
                          className="h-full bg-[#E10600] transition-all duration-75"
                          style={{ width: `${Math.min(100, Math.max(8, audioLevel * 100))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleTogglePauseVoice}
                    aria-label={isPaused ? "Resume recording" : "Pause recording"}
                    className="w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--line)] flex items-center justify-center cursor-pointer"
                  >
                    {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStopVoiceRecording()}
                    aria-label="Finish recording"
                    className="w-10 h-10 rounded-xl bg-[#E10600] text-white flex items-center justify-center cursor-pointer"
                  >
                    <Square className="w-4 h-4 fill-current" />
                  </button>
                </div>
              </div>
            )}

            {/* Selected Multi-Photo Preview Grid */}
            {selectedImages.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--fg-muted)]">
                  <span className="font-bold">
                    {selectedImages.length} photo{selectedImages.length === 1 ? "" : "s"} selected (max {MAX_PHOTOS})
                  </span>
                  {selectedImages.length < MAX_PHOTOS && (
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="text-xs font-bold text-[var(--primary)] hover:underline cursor-pointer"
                    >
                      + Add more
                    </button>
                  )}
                </div>
                <div
                  className={`grid gap-2 ${
                    selectedImages.length === 1 ? "grid-cols-1" : "grid-cols-2 sm:grid-cols-3"
                  }`}
                >
                  {selectedImages.map((img, idx) => (
                    <div
                      key={img.id}
                      className="relative rounded-2xl overflow-hidden border border-[var(--line)] bg-black/5 dark:bg-black/40 aspect-[4/3]"
                    >
                      <img
                        src={img.url}
                        alt={`Selected upload ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(img.id)}
                        disabled={submitting}
                        aria-label={`Remove photo ${idx + 1}`}
                        className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-[#E10600] transition cursor-pointer shadow"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Selected Video Preview */}
            {videoPreviewUrl && (
              <div className="relative rounded-2xl overflow-hidden border border-[var(--line)] bg-black">
                <video
                  src={videoPreviewUrl}
                  controls
                  playsInline
                  className="w-full max-h-[260px] object-contain"
                />
                <button
                  type="button"
                  onClick={handleRemoveVideo}
                  disabled={submitting}
                  aria-label="Remove selected video"
                  className="absolute top-2.5 right-2.5 w-9 h-9 rounded-full bg-black/80 text-white flex items-center justify-center hover:bg-[#E10600] transition cursor-pointer shadow"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Recorded / Existing Voice Note Preview */}
            {(audioResult || existingAudioUrl) && !isRecording && (
              <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--fg)] flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5 text-amber-500" />
                    Voice Note ({formatTimer(audioResult?.durationSec ?? existingAudioDuration ?? 0)})
                  </span>
                  <button
                    type="button"
                    onClick={handleRemoveVoice}
                    disabled={submitting}
                    className="text-xs font-bold text-[#E10600] hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
                <audio
                  src={audioResult?.previewUrl || existingAudioUrl}
                  controls
                  className="w-full h-10"
                />
              </div>
            )}

            {/* Upload Progress Bar */}
            {submitting && (
              <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-[var(--fg)]">
                  <span className="flex items-center gap-2 truncate">
                    {uploadPct >= 100 ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : (
                      <Loader2 className="w-4 h-4 text-[var(--primary)] animate-spin shrink-0" />
                    )}
                    <span className="truncate">{uploadStatus || "Publishing..."}</span>
                  </span>
                  <span className="font-mono tabular-nums shrink-0">{uploadPct}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-[var(--line)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--primary)] rounded-full transition-all duration-200"
                    style={{ width: `${Math.min(100, Math.max(4, uploadPct))}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Sticky Footer Publish Bar */}
          <div className="px-4 sm:px-5 py-3 border-t border-[var(--line)] bg-[var(--surface)] flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canPublish}
              className="afh-btn-red-glow min-h-[44px] px-6 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isEditing ? "Saving..." : "Publishing..."}</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>{isEditing ? "Save Changes" : "Publish Post"}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default SocialPostComposerModal;
