import React, { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext";
import PageHero from "./PageHero";
import {
  MessageSquare,
  Heart,
  Share2,
  AlertTriangle,
  Send,
  ShieldAlert,
  Sparkles,
  Filter,
  PlusCircle,
  CheckCircle2,
  Upload,
  Loader2,
  Trophy,
  Trash2,
  UserX,
  X,
  Mic,
  Square,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  UserPlus,
  UserCheck,
  Search,
  Bell,
  Eye,
  Edit3,
  Calendar,
  Compass,
  Users,
  ChevronRight,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Check,
  Copy,
} from "lucide-react";
import {
  CommunityCategory,
  CommunityCommentItem,
  CommunityNotification,
  CommunityPost,
  CommunityUserProfile,
} from "../types";
import {
  addPostComment,
  batchCheckUserLikedPosts,
  checkIsFollowing,
  createCommunityPost,
  deleteCommunityPost,
  deletePostComment,
  fetchCommunityFeed,
  fetchCommunityProfile,
  fetchFollowingIds,
  fetchPostComments,
  fetchUserNotifications,
  followCommunityUser,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  PARTNER_PING_PRESETS,
  sendTrainingPartnerPing,
  togglePostLike,
  unfollowCommunityUser,
  updateCommunityProfile,
  uploadCommunityMediaWithPath,
} from "../services/communityService";
import {
  blobToNamedFile,
  generateVideoPoster,
  optimizeFeedImage,
} from "../utils/mediaOptimizer";
import { hasPaidAccess, redirectToUpgradePricing } from "../utils/accessControl";
import PremiumPaywall from "./PremiumPaywall";
import {
  blockCommunityUser,
  fetchBlockedUsers,
  fetchCommunityReports,
  REPORT_REASON_OPTIONS,
  resolveCommunityReport,
  submitCommunityReport,
  unblockCommunityUser,
  type BlockedUserDoc,
  type CommunityReportDoc,
  type ReportReason,
} from "../services/communityModerationService";
import { AudioRecorderManager, type AudioRecordingResult } from "../utils/audioRecorder";
import { triggerHapticImpact } from "../utils/haptics";

const CATEGORIES: { label: string; value: CommunityCategory | "All" }[] = [
  { label: "All Feeds", value: "All" },
  { label: "Workout Results", value: "Workout Result" },
  { label: "Progress Pics", value: "Progress Picture" },
  { label: "Transformations", value: "Transformation Story" },
  { label: "Milestones", value: "Achievement" },
  { label: "Challenges", value: "Challenge" },
  { label: "Nutrition & Fuel", value: "Nutrition & Fuel" },
  { label: "Form Checks", value: "Form Check" },
  { label: "Motivation", value: "Motivation" },
  { label: "General Chat", value: "General Discussion" },
];

function formatTimeAgo(isoString: string): string {
  try {
    const diffMs = Date.now() - new Date(isoString).getTime();
    const diffSec = Math.floor(diffMs / 1000);
    if (diffSec < 45) return "Just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDays = Math.floor(diffHr / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return new Date(isoString).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: diffDays > 300 ? "numeric" : undefined,
    });
  } catch {
    return "Recently";
  }
}

export default function CommunityView() {
  const { user, customChallenges, setView } = useApp();
  const isPaidMember = hasPaidAccess(user);

  // Feed State
  const [activeTab, setActiveTab] = useState<"discover" | "following" | "moderation">("discover");
  const [selectedCategory, setSelectedCategory] = useState<CommunityCategory | "All">("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Social Connections & Block Lists
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUserDoc[]>([]);
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());

  // Post Creation Studio State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showPartnerModal, setShowPartnerModal] = useState(false);
  const [postContent, setPostContent] = useState("");
  const [postCategory, setPostCategory] = useState<CommunityCategory>("General Discussion");
  const [selectedChallengeId, setSelectedChallengeId] = useState<string>("");
  const [challengeDayNum, setChallengeDayNum] = useState<number | undefined>(undefined);
  
  // Media Upload State
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaType, setMediaType] = useState<"image" | "video" | "audio" | "none">("none");
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string>("");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatusText, setUploadStatusText] = useState("");
  const [submittingPost, setSubmittingPost] = useState(false);

  // Audio Recorder State
  const recorderRef = useRef<AudioRecorderManager | null>(null);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [audioElapsed, setAudioElapsed] = useState(0);
  const [audioVolume, setAudioVolume] = useState(0);
  const [audioResult, setAudioResult] = useState<AudioRecordingResult | null>(null);
  const [isPlayingAudioPreview, setIsPlayingAudioPreview] = useState(false);
  const previewAudioElementRef = useRef<HTMLAudioElement | null>(null);

  // Comments Drawer / Modal State
  const [activeCommentPost, setActiveCommentPost] = useState<CommunityPost | null>(null);
  const [commentsList, setCommentsList] = useState<CommunityCommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentInput, setCommentInput] = useState("");
  const [replyingTo, setReplyingTo] = useState<{ id: string; name: string } | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);

  // Profile View Modal State
  const [viewingProfileUid, setViewingProfileUid] = useState<string | null>(null);
  const [profileData, setProfileData] = useState<CommunityUserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [editingBio, setEditingBio] = useState(false);
  const [editBioText, setEditBioText] = useState("");
  const [editInterestsText, setEditInterestsText] = useState("");

  // Notifications State
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<CommunityNotification[]>([]);
  const [unreadNotifsCount, setUnreadNotifsCount] = useState(0);

  // Moderation & Safety State
  const [reportingPost, setReportingPost] = useState<CommunityPost | null>(null);
  const [reportReason, setReportReason] = useState<ReportReason>("inappropriate");
  const [reportNote, setReportNote] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportsList, setReportsList] = useState<CommunityReportDoc[]>([]);
  const [loadingReports, setLoadingReports] = useState(false);
  const [blockingUserId, setBlockingUserId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    type: "delete_post" | "block_user";
    postId?: string;
    targetUserId?: string;
    targetName?: string;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [openPostMenuId, setOpenPostMenuId] = useState<string | null>(null);

  // Training Partner Check-In Pings State
  const [showPartnerPingsModal, setShowPartnerPingsModal] = useState(false);
  const [selectedPingPreset, setSelectedPingPreset] = useState<string>(PARTNER_PING_PRESETS[0]);
  const [sendingPingToUid, setSendingPingToUid] = useState<string | null>(null);

  // Toasts & Feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<"success" | "error" | "info">("info");

  const showToast = (msg: string, type: "success" | "error" | "info" = "info") => {
    setToastMessage(msg);
    setToastType(type);
    setTimeout(() => setToastMessage(null), 3800);
  };

  // --------------------------------------------------------------------------
  // Lifecycle & Initial Data Fetching
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!isPaidMember) {
      setLoadingPosts(false);
      return;
    }
    loadFeed();
    if (user?.uid) {
      fetchFollowingIds(user.uid).then(setFollowingIds).catch(() => {});
      fetchBlockedUsers(user.uid).then(setBlockedUsers).catch(() => {});
      loadNotifications();
    }
  }, [user?.uid, activeTab, selectedCategory, isPaidMember]);

  const loadFeed = async () => {
    setLoadingPosts(true);
    try {
      const res = await fetchCommunityFeed({
        feedType: activeTab === "following" ? "following" : "discover",
        currentUserId: user?.uid,
        category: selectedCategory === "All" ? undefined : selectedCategory,
        searchQuery: searchQuery.trim() || undefined,
        limitCount: 30,
      });
      setPosts(res.posts);

      // Pre-check liked states using TTL-cached batched lookup (avoids N+1 Firestore spikes)
      if (user?.uid) {
        const likedSet = await batchCheckUserLikedPosts(res.posts, user.uid);
        setLikedPostIds(likedSet);
      }
    } catch (err: any) {
      console.error("[CommunityView] Feed load error:", err);
      showToast("Could not sync community feed. Using offline cached posts.", "error");
    } finally {
      setLoadingPosts(false);
      setRefreshing(false);
    }
  };

  const loadNotifications = async () => {
    if (!user?.uid) return;
    try {
      const notifs = await fetchUserNotifications(user.uid);
      setNotifications(notifs);
      setUnreadNotifsCount(notifs.filter((n) => !n.read).length);
    } catch {}
  };

  const loadAdminReports = async () => {
    if (!user || user.role !== "admin") return;
    setLoadingReports(true);
    try {
      const list = await fetchCommunityReports();
      setReportsList(list);
    } catch (err) {
      console.warn("Could not fetch reports:", err);
    } finally {
      setLoadingReports(false);
    }
  };

  useEffect(() => {
    if (activeTab === "moderation" && user?.role === "admin") {
      loadAdminReports();
    }
  }, [activeTab, user?.role]);

  // --------------------------------------------------------------------------
  // Audio Recorder Actions
  // --------------------------------------------------------------------------
  const startAudioRecording = async () => {
    try {
      if (!AudioRecorderManager.isSupported()) {
        showToast("Audio recording is not supported in this browser.", "error");
        return;
      }
      const manager = new AudioRecorderManager();
      recorderRef.current = manager;

      manager.onVolumeChange = (vol) => setAudioVolume(vol);
      manager.onTimeUpdate = (elapsed) => setAudioElapsed(elapsed);
      manager.onMaxDurationReached = () => stopAudioRecording();

      await manager.start();
      setIsRecordingAudio(true);
      setAudioResult(null);
      setMediaType("audio");
    } catch (err: any) {
      console.error("Audio recording start failure:", err);
      showToast(err.message || "Failed to start microphone.", "error");
    }
  };

  const stopAudioRecording = async () => {
    if (!recorderRef.current) return;
    try {
      const res = await recorderRef.current.stop();
      setAudioResult(res);
      setMediaPreviewUrl(res.previewUrl);
      setIsRecordingAudio(false);
    } catch (err: any) {
      showToast(err.message || "Failed to stop recording.", "error");
      setIsRecordingAudio(false);
    }
  };

  const cancelAudioRecording = () => {
    if (recorderRef.current) {
      recorderRef.current.cancel();
      recorderRef.current = null;
    }
    setIsRecordingAudio(false);
    setAudioResult(null);
    if (mediaType === "audio") {
      setMediaType("none");
      setMediaPreviewUrl("");
    }
  };

  // --------------------------------------------------------------------------
  // File Picker Handlers (Image / Video)
  // --------------------------------------------------------------------------
  const handleMediaFileSelect = (e: React.ChangeEvent<HTMLInputElement>, type: "image" | "video") => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Size checks
    const maxMb = type === "video" ? 50 : 25;
    if (file.size > maxMb * 1024 * 1024) {
      showToast(`Selected ${type} exceeds the ${maxMb}MB limit.`, "error");
      return;
    }

    setMediaFile(file);
    setMediaType(type);
    setMediaPreviewUrl(URL.createObjectURL(file));
    cancelAudioRecording();
  };

  const removeSelectedMedia = () => {
    if (mediaPreviewUrl && mediaType !== "none") {
      try {
        URL.revokeObjectURL(mediaPreviewUrl);
      } catch {}
    }
    setMediaFile(null);
    setMediaType("none");
    setMediaPreviewUrl("");
    setAudioResult(null);
  };

  // --------------------------------------------------------------------------
  // Create Post Submission
  // --------------------------------------------------------------------------
  const handleCreatePostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      showToast("Please sign in to publish a community post.", "error");
      return;
    }
    if (!postContent.trim() && !mediaFile && !audioResult) {
      showToast("Please enter a caption or record/attach media.", "error");
      return;
    }

    setSubmittingPost(true);
    setUploadProgress(0);
    setUploadStatusText("Preparing post data...");

    const tempPostId = `post_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    let uploadedImageUrl: string | undefined = undefined;
    let uploadedVideoUrl: string | undefined = undefined;
    let uploadedAudioUrl: string | undefined = undefined;
    const uploadedPaths: string[] = [];
    const uploadedMediaItems: Array<{ url: string; type: "image" | "video"; thumbUrl?: string; posterUrl?: string }> = [];
    let audioSec: number | undefined = undefined;

    try {
      // 1. Compress/optimize media, generate thumbnails/posters, and upload permanently to Firebase Storage
      if (mediaType === "image" && mediaFile) {
        setUploadStatusText("Optimizing photo...");
        const optimized = await optimizeFeedImage(mediaFile);
        const mainFile = blobToNamedFile(optimized.mainBlob, mediaFile.name, optimized.mainExt, optimized.mainMime);
        const res = await uploadCommunityMediaWithPath(
          mainFile,
          user.uid,
          tempPostId,
          "image",
          (pct, st) => {
            setUploadProgress(pct);
            setUploadStatusText(st);
          }
        );
        uploadedImageUrl = res.url;
        if (res.path) uploadedPaths.push(res.path);

        let thumbUrl: string | undefined;
        if (optimized.thumbBlob) {
          try {
            const thumbFile = blobToNamedFile(optimized.thumbBlob, `${mediaFile.name}_thumb`, optimized.thumbExt, optimized.thumbMime);
            const thumbRes = await uploadCommunityMediaWithPath(thumbFile, user.uid, tempPostId, "image");
            thumbUrl = thumbRes.url;
            if (thumbRes.path) uploadedPaths.push(thumbRes.path);
          } catch {
            // Non-fatal
          }
        }
        uploadedMediaItems.push({
          url: res.url,
          type: "image",
          ...(thumbUrl ? { thumbUrl } : {}),
        });
      } else if (mediaType === "video" && mediaFile) {
        const res = await uploadCommunityMediaWithPath(
          mediaFile,
          user.uid,
          tempPostId,
          "video",
          (pct, st) => {
            setUploadProgress(pct);
            setUploadStatusText(st);
          }
        );
        uploadedVideoUrl = res.url;
        if (res.path) uploadedPaths.push(res.path);

        let posterUrl: string | undefined;
        try {
          const poster = await generateVideoPoster(mediaFile);
          if (poster?.posterBlob) {
            const posterFile = blobToNamedFile(poster.posterBlob, `${mediaFile.name}_poster`, poster.posterExt, poster.posterMime);
            const posterRes = await uploadCommunityMediaWithPath(posterFile, user.uid, tempPostId, "image");
            posterUrl = posterRes.url;
            if (posterRes.path) uploadedPaths.push(posterRes.path);
          }
        } catch {
          // Non-fatal
        }
        uploadedMediaItems.push({
          url: res.url,
          type: "video",
          ...(posterUrl ? { posterUrl } : {}),
        });
      } else if (mediaType === "audio" && audioResult) {
        const res = await uploadCommunityMediaWithPath(
          audioResult.blob,
          user.uid,
          tempPostId,
          "audio",
          (pct, st) => {
            setUploadProgress(pct);
            setUploadStatusText(st);
          }
        );
        uploadedAudioUrl = res.url;
        if (res.path) uploadedPaths.push(res.path);
        audioSec = audioResult.durationSec;
      }

      setUploadStatusText("Publishing to Athlete Community...");

      // Selected challenge label if linked
      const matchedChallenge = customChallenges.find((c) => c.id === selectedChallengeId);

      const created = await createCommunityPost({
        id: tempPostId,
        userId: user.uid,
        userDisplayName: user.displayName || user.username || "Athlete",
        ...(user.username ? { userUsername: user.username } : {}),
        ...(user.photoURL ? { userPhotoUrl: user.photoURL } : {}),
        userEmail: user.email || "",
        content: postContent.trim(),
        category: postCategory,
        mediaType,
        ...(uploadedImageUrl ? { imageUrl: uploadedImageUrl } : {}),
        ...(uploadedVideoUrl ? { videoUrl: uploadedVideoUrl } : {}),
        ...(uploadedMediaItems.length > 0
          ? {
              mediaUrls: uploadedMediaItems.map((m) => m.url),
              mediaItems: uploadedMediaItems,
            }
          : {}),
        ...(uploadedPaths.length > 0 ? { mediaPaths: uploadedPaths } : {}),
        ...(uploadedAudioUrl ? { audioUrl: uploadedAudioUrl } : {}),
        ...(typeof audioSec === "number" ? { audioDurationSec: audioSec } : {}),
        ...(selectedChallengeId ? { challengeId: selectedChallengeId } : {}),
        ...(matchedChallenge?.title ? { challengeTitle: matchedChallenge.title } : {}),
        ...(challengeDayNum ? { challengeDayNumber: challengeDayNum } : {}),
        likes: [],
        comments: [],
      });

      // Update local feed
      setPosts((prev) => [created, ...prev]);

      // Reset Modal & State
      setPostContent("");
      removeSelectedMedia();
      setSelectedChallengeId("");
      setChallengeDayNum(undefined);
      setShowCreateModal(false);
      showToast("Post shared to the ALEXFITNESSHUB community!", "success");
    } catch (err: any) {
      console.error("[CommunityView] Post publish failed:", err);
      showToast(err.message || "Failed to publish post. Please retry.", "error");
    } finally {
      setSubmittingPost(false);
      setUploadProgress(0);
      setUploadStatusText("");
    }
  };

  // --------------------------------------------------------------------------
  // Interactions: Like, Comments, Share, Follow
  // --------------------------------------------------------------------------
  const handleToggleLike = async (post: CommunityPost) => {
    if (!user) {
      showToast("Please sign in to like community posts.", "error");
      return;
    }

    const wasLiked = likedPostIds.has(post.id);
    const delta = wasLiked ? -1 : 1;

    // Optimistic UI update
    setLikedPostIds((prev) => {
      const next = new Set(prev);
      if (wasLiked) next.delete(post.id);
      else next.add(post.id);
      return next;
    });

    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              likeCount: Math.max(0, (p.likeCount ?? p.likes?.length ?? 0) + delta),
            }
          : p
      )
    );

    try {
      await togglePostLike(
        post.id,
        user.uid,
        {
          displayName: user.displayName || user.username || "Athlete",
          username: user.username,
          photoURL: user.photoURL,
        },
        post.userId,
        post.content
      );
      } catch (err: any) {
      // Revert on error
      setLikedPostIds((prev) => {
        const next = new Set(prev);
        if (wasLiked) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? {
                ...p,
                likeCount: Math.max(0, (p.likeCount ?? p.likes?.length ?? 0) - delta),
              }
            : p
        )
      );
      const errMsg = err?.message || err?.code || "Could not record like. Please retry.";
      showToast(String(errMsg), "error");
    }
  };

  const handleOpenComments = async (post: CommunityPost) => {
    setActiveCommentPost(post);
    setLoadingComments(true);
    setReplyingTo(null);
    setCommentInput("");
    try {
      const list = await fetchPostComments(post.id);
      // Combine with any embedded comments
      const combined = list.length > 0 ? list : (post.comments || []);
      setCommentsList(combined);
    } catch {
      setCommentsList(post.comments || []);
    } finally {
      setLoadingComments(false);
    }
  };

  const handleAddCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeCommentPost) return;
    if (!commentInput.trim()) return;

    setSubmittingComment(true);
    try {
      const newComment = await addPostComment({
        postId: activeCommentPost.id,
        userId: user.uid,
        userMeta: {
          displayName: user.displayName || user.username || "Athlete",
          username: user.username,
          photoURL: user.photoURL,
        },
        content: commentInput,
        parentId: replyingTo?.id,
        replyToDisplayName: replyingTo?.name,
        postAuthorId: activeCommentPost.userId,
      });

      setCommentsList((prev) => [...prev, newComment]);
      setCommentInput("");
      setReplyingTo(null);

      // Increment count on feed
      setPosts((prev) =>
        prev.map((p) =>
          p.id === activeCommentPost.id
            ? { ...p, commentCount: (p.commentCount || 0) + 1 }
            : p
        )
      );
    } catch (err) {
      showToast("Failed to post comment.", "error");
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!activeCommentPost) return;
    try {
      await deletePostComment(activeCommentPost.id, commentId);
      setCommentsList((prev) => prev.filter((c) => c.id !== commentId));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === activeCommentPost.id
            ? { ...p, commentCount: Math.max(0, (p.commentCount || 1) - 1) }
            : p
        )
      );
      showToast("Comment deleted.", "success");
    } catch {
      showToast("Failed to delete comment.", "error");
    }
  };

  const handleSharePost = async (post: CommunityPost) => {
    const shareUrl = `${window.location.origin}/community?post=${post.id}`;
    const shareText = `Check out this workout update from ${post.userDisplayName} on ALEXFITNESSHUB!`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: "ALEXFITNESSHUB Athlete Update",
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {}
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Community post link copied to clipboard!", "success");
    } catch {
      showToast("Share URL: " + shareUrl, "info");
    }
  };

  const handleToggleFollow = async (targetUserId: string, targetName: string) => {
    if (!user) {
      showToast("Please sign in to follow athletes.", "error");
      return;
    }
    const isCurrentlyFollowing = followingIds.includes(targetUserId);

    // Optimistic toggle
    setFollowingIds((prev) =>
      isCurrentlyFollowing
        ? prev.filter((id) => id !== targetUserId)
        : [...prev, targetUserId]
    );

    try {
      if (isCurrentlyFollowing) {
        await unfollowCommunityUser(user.uid, targetUserId);
        showToast(`Unfollowed ${targetName}.`, "info");
      } else {
        await followCommunityUser({
          currentUserId: user.uid,
          currentUserMeta: {
            displayName: user.displayName || user.username || "Athlete",
            username: user.username,
            photoURL: user.photoURL,
          },
          targetUserId,
        });
        showToast(`Now following ${targetName}!`, "success");
      }
    } catch {
      // Revert
      setFollowingIds((prev) =>
        isCurrentlyFollowing
          ? [...prev, targetUserId]
          : prev.filter((id) => id !== targetUserId)
      );
      showToast("Action failed. Please retry.", "error");
    }
  };

  // --------------------------------------------------------------------------
  // User Profile Viewing & Bio Editing
  // --------------------------------------------------------------------------
  const handleOpenProfile = async (targetUserId: string) => {
    setViewingProfileUid(targetUserId);
    setLoadingProfile(true);
    setEditingBio(false);
    try {
      const p = await fetchCommunityProfile(targetUserId);
      setProfileData(p);
      setEditBioText(p?.bio || "");
      setEditInterestsText((p?.fitnessInterests || []).join(", "));
    } catch {
      showToast("Could not load athlete profile.", "error");
    } finally {
      setLoadingProfile(false);
    }
  };

  const handleSaveProfileEdits = async () => {
    if (!user || user.uid !== viewingProfileUid) return;
    const interests = editInterestsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      await updateCommunityProfile(user.uid, {
        bio: editBioText.trim(),
        fitnessInterests: interests,
      });
      setProfileData((prev) =>
        prev
          ? {
              ...prev,
              bio: editBioText.trim(),
              fitnessInterests: interests,
            }
          : null
      );
      setEditingBio(false);
      showToast("Community profile bio updated!", "success");
    } catch {
      showToast("Failed to update profile.", "error");
    }
  };

  // --------------------------------------------------------------------------
  // Moderation & Safety Actions
  // --------------------------------------------------------------------------
  const handleOpenReportDialog = (post: CommunityPost) => {
    if (!user) {
      showToast("Please sign in to report content.", "error");
      return;
    }
    setReportingPost(post);
    setReportReason("inappropriate");
    setReportNote("");
  };

  const handleSubmitReportForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingPost || !user) return;
    setSubmittingReport(true);
    try {
      await submitCommunityReport({
        postId: reportingPost.id,
        postAuthorId: reportingPost.userId,
        postSnippet: reportingPost.content.slice(0, 160),
        reason: reportReason,
        note: reportNote,
        reporterId: user.uid,
        reporterName: user.displayName || user.username || "Athlete",
      });
      setReportingPost(null);
      showToast("Report submitted to the ALEXFITNESSHUB moderation desk.", "success");
    } catch (err: any) {
      showToast(err.message || "Failed to submit report.", "error");
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleBlockAthlete = (targetUserId: string, targetName: string) => {
    if (!user) return;
    setOpenPostMenuId(null);
    setConfirmAction({ type: "block_user", targetUserId, targetName });
  };

  const handleDeletePost = (postId: string) => {
    if (!user) return;
    setOpenPostMenuId(null);
    setConfirmAction({ type: "delete_post", postId });
  };

  const handleConfirmModalAction = async () => {
    if (!confirmAction || !user) return;
    setConfirmBusy(true);
    try {
      if (confirmAction.type === "block_user" && confirmAction.targetUserId) {
        const targetId = confirmAction.targetUserId;
        const targetName = confirmAction.targetName || "Athlete";
        setBlockingUserId(targetId);
        const nextBlocked = await blockCommunityUser({
          uid: user.uid,
          blockedUserId: targetId,
          displayName: targetName,
        });
        setBlockedUsers(nextBlocked);
        setPosts((prev) => prev.filter((p) => p.userId !== targetId));
        showToast(`Athlete ${targetName} blocked.`, "info");
      } else if (confirmAction.type === "delete_post" && confirmAction.postId) {
        const postId = confirmAction.postId;
        const targetPost = posts.find((p) => p.id === postId);
        const mediaUrls = targetPost
          ? [
              ...(Array.isArray(targetPost.mediaUrls) ? targetPost.mediaUrls : []),
              ...(targetPost.imageUrl ? [targetPost.imageUrl] : []),
              ...(targetPost.videoUrl ? [targetPost.videoUrl] : []),
              ...(targetPost.audioUrl ? [targetPost.audioUrl] : []),
            ]
          : [];
        await deleteCommunityPost(
          postId,
          user.uid,
          user.role === "admin",
          targetPost?.mediaPaths,
          mediaUrls
        );
        setPosts((prev) => prev.filter((p) => p.id !== postId));
        showToast("Post deleted from community feed.", "success");
      }
      setConfirmAction(null);
    } catch (err: any) {
      showToast(
        err?.message ||
          (confirmAction.type === "block_user"
            ? "Failed to block user."
            : "Failed to delete post."),
        "error"
      );
    } finally {
      setBlockingUserId(null);
      setConfirmBusy(false);
    }
  };

  const handleSendPartnerPing = async (
    targetUserId: string,
    targetName: string,
    options?: { message?: string; isReply?: boolean }
  ) => {
    if (!user) {
      showToast("Please sign in to send a check-in ping.", "error");
      return;
    }
    setOpenPostMenuId(null);
    setSendingPingToUid(targetUserId);
    try {
      const result = await sendTrainingPartnerPing({
        recipientId: targetUserId,
        senderId: user.uid,
        senderName: user.displayName || user.username || "Athlete",
        senderUsername: user.username,
        senderPhotoUrl: user.photoURL,
        message: options?.message || selectedPingPreset,
        isReply: options?.isReply,
      });
      if (result.ok === true) {
        void triggerHapticImpact();
        showToast(
          options?.isReply
            ? `Checked in back with ${targetName}!`
            : `Check-in ping sent to ${targetName}!`,
          "success"
        );
      } else if (result.reason === "cooldown") {
        showToast(
          `Already pinged ${targetName}. Try again in ${result.waitMinutes || 60} min.`,
          "info"
        );
      } else if (result.reason === "self") {
        showToast("You cannot ping yourself.", "info");
      } else {
        showToast("Could not send check-in ping right now. Please try again.", "error");
      }
    } finally {
      setSendingPingToUid(null);
    }
  };

  const handleAdminResolveReport = async (
    reportId: string,
    action: "dismiss" | "delete_post",
    postId?: string
  ) => {
    try {
      await resolveCommunityReport(reportId, action, postId);
      setReportsList((prev) => prev.filter((r) => r.reportId !== reportId));
      if (action === "delete_post" && postId) {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
      }
      showToast(
        action === "delete_post"
          ? "Offending post removed and report resolved."
          : "Report dismissed.",
        "success"
      );
    } catch {
      showToast("Failed to process report.", "error");
    }
  };

  // --------------------------------------------------------------------------
  // Render
  // --------------------------------------------------------------------------
  if (!isPaidMember) {
    return (
      <div className="min-h-screen bg-[#080808] text-white px-4 py-8 max-w-2xl mx-auto">
        <PremiumPaywall
          title="Unlock Athlete Community & Posting"
          subtitle="Subscribe from ₦6,999/month to access the community feed, upload photos and videos, like, comment, and connect. Cardio Center remains free for everyone."
          badge="Premium Members Only"
          benefits={[
            "Post workout photos, videos & voice notes permanently",
            "Discover & follow athletes across all challenges",
            "Like, comment & report moderation tools",
            "Full access to workouts, challenges & Groq AI daily meal plans"
          ]}
          onSubscribe={() => redirectToUpgradePricing("Community Feed & Posting", setView)}
          onMaybeLater={() => setView("cardio")}
          secondaryAction={{
            label: "Open Free Cardio Center",
            onClick: () => setView("cardio")
          }}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#080808] text-white pb-28 pt-2">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-4 right-4 z-50 px-5 py-3 rounded-lg shadow-2xl flex items-center gap-3 border text-sm font-medium transition-all duration-200 ${
            toastType === "success"
              ? "bg-[#171719] border-emerald-500/40 text-emerald-300"
              : toastType === "error"
              ? "bg-[#171719] border-[#E10600]/50 text-red-400"
              : "bg-[#171719] border-white/20 text-neutral-200"
          }`}
        >
          {toastType === "success" ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : toastType === "error" ? (
            <AlertTriangle className="w-5 h-5 text-[#E10600] shrink-0" />
          ) : (
            <Sparkles className="w-5 h-5 text-neutral-400 shrink-0" />
          )}
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Hero Header */}
      <div className="max-w-4xl mx-auto px-4 mb-4">
        <PageHero
          title="ATHLETE COMMUNITY"
          description="Real progress, verified achievements, and daily motivation from dedicated ALEXFITNESSHUB athletes."
          category="Live Social Hub"
        />
      </div>

      <div className="max-w-4xl mx-auto px-4 space-y-5">
        {/* Top Control Bar: Feeds, Search, Notifications, Create Button */}
        <div className="bg-[#171719] border border-white/10 rounded-2xl p-4 shadow-xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Feed Tabs */}
            <div className="flex items-center gap-1 bg-[#0D0D0E] p-1 rounded-xl border border-white/5">
              <button
                type="button"
                onClick={() => setActiveTab("discover")}
                className={`px-4 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider flex items-center gap-2 transition-all ${
                  activeTab === "discover"
                    ? "bg-[#E10600] text-white shadow-md"
                    : "text-neutral-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <Compass className="w-4 h-4" />
                Discover
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("following")}
                className={`px-4 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider flex items-center gap-2 transition-all ${
                  activeTab === "following"
                    ? "bg-[#E10600] text-white shadow-md"
                    : "text-neutral-400 hover:text-white hover:bg-white/5"
                }`}
              >
                <Users className="w-4 h-4" />
                Following
                {followingIds.length > 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/20 text-white font-mono">
                    {followingIds.length}
                  </span>
                )}
              </button>

              {user?.role === "admin" && (
                <button
                  type="button"
                  onClick={() => setActiveTab("moderation")}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider flex items-center gap-2 transition-all ${
                    activeTab === "moderation"
                      ? "bg-[#E10600] text-white shadow-md"
                      : "text-amber-400 hover:text-amber-300 hover:bg-white/5"
                  }`}
                >
                  <ShieldAlert className="w-4 h-4" />
                  Desk
                  {reportsList.length > 0 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500 text-black font-bold">
                      {reportsList.length}
                    </span>
                  )}
                </button>
              )}
            </div>

            {/* Actions: Notifications, Check-In Pings & Share Post Button */}
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {user && (
                <button
                  type="button"
                  aria-label="View notifications"
                  onClick={() => {
                    setShowNotifications(true);
                    markAllNotificationsAsRead(notifications).catch(() => {});
                    setUnreadNotifsCount(0);
                  }}
                  className="relative min-h-[42px] min-w-[42px] p-2.5 rounded-xl bg-[#0D0D0E] border border-white/10 hover:border-white/25 text-neutral-300 hover:text-white flex items-center justify-center transition-all cursor-pointer"
                  title="Community Notifications"
                >
                  <Bell className="w-5 h-5" />
                  {unreadNotifsCount > 0 && (
                    <span className="absolute -top-1 -right-1 bg-[#E10600] text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full border-2 border-[#171719] animate-pulse">
                      {unreadNotifsCount}
                    </span>
                  )}
                </button>
              )}

              <button
                id="community-partner-pings-btn"
                type="button"
                onClick={() => {
                  if (!user) {
                    showToast("Please sign in to ping training partners.", "error");
                    return;
                  }
                  void triggerHapticImpact();
                  setShowPartnerPingsModal(true);
                }}
                className="min-h-[42px] bg-[#0D0D0E] hover:bg-white/10 text-white font-semibold text-xs uppercase tracking-wider px-3.5 py-2.5 rounded-xl flex items-center gap-2 border border-[#E10600]/40 transition-all cursor-pointer active:scale-95"
                title="Send a workout check-in ping to a training partner"
              >
                <Sparkles className="w-4 h-4 text-[#E10600] shrink-0" />
                <span>Check-In Pings</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    showToast("Please sign in to publish a community post.", "error");
                    return;
                  }
                  setShowCreateModal(true);
                }}
                className="min-h-[42px] flex-1 sm:flex-none justify-center bg-[#E10600] hover:bg-red-700 text-white font-semibold text-xs uppercase tracking-wider px-4 py-2.5 rounded-xl flex items-center gap-2 shadow-lg transition-all cursor-pointer active:scale-95"
              >
                <PlusCircle className="w-4 h-4 shrink-0" />
                <span>Create Post</span>
              </button>
            </div>
          </div>

          {/* Search & Categories Bar (for Discover & Following) */}
          {activeTab !== "moderation" && (
            <div className="space-y-3 pt-2 border-t border-white/5">
              {/* Search Bar */}
              <div className="relative">
                <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search athlete posts, workouts, @usernames, or categories..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && loadFeed()}
                  className="w-full bg-[#0D0D0E] border border-white/10 rounded-xl pl-10 pr-10 py-2.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-[#E10600]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchQuery("");
                      setTimeout(loadFeed, 50);
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Category Filter Chips */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1.5 scrollbar-none">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.value}
                    type="button"
                    onClick={() => setSelectedCategory(cat.value)}
                    className={`shrink-0 px-3 py-1.5 rounded-lg text-[11px] font-medium tracking-wide transition-all border ${
                      selectedCategory === cat.value
                        ? "bg-white text-black border-white font-bold"
                        : "bg-[#0D0D0E] text-neutral-400 border-white/10 hover:border-white/20 hover:text-neutral-200"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ================================================================= */}
        {/* POSTS FEED STREAM */}
        {/* ================================================================= */}
        {activeTab !== "moderation" && (
          <div className="space-y-4">
            {loadingPosts ? (
              <div className="flex flex-col items-center justify-center py-20 bg-[#171719] border border-white/10 rounded-2xl">
                <Loader2 className="w-8 h-8 text-[#E10600] animate-spin mb-3" />
                <p className="text-neutral-400 text-xs tracking-wider uppercase font-mono">
                  Loading verified community feed...
                </p>
              </div>
            ) : posts.length === 0 ? (
              <div className="text-center py-16 px-4 bg-[#171719] border border-white/10 rounded-2xl space-y-4">
                <div className="w-14 h-14 mx-auto rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
                  <Compass className="w-7 h-7 text-neutral-500" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-white uppercase tracking-wide">
                    {activeTab === "following" ? "No Following Posts Yet" : "No Community Posts Found"}
                  </h3>
                  <p className="text-xs text-neutral-400 max-w-sm mx-auto">
                    {activeTab === "following"
                      ? "You haven't followed any athletes yet, or they haven't posted recently. Switch to Discover to find athletes!"
                      : "Be the first athlete to share a progress photo, workout result, or voice note!"}
                  </p>
                </div>
                <div className="pt-2">
                  {activeTab === "following" ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab("discover")}
                      className="px-5 py-2.5 bg-[#E10600] text-white text-xs font-semibold rounded-xl uppercase tracking-wider"
                    >
                      Browse Discover Feed
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowCreateModal(true)}
                      className="px-5 py-2.5 bg-[#E10600] text-white text-xs font-semibold rounded-xl uppercase tracking-wider"
                    >
                      Share Your Workout
                    </button>
                  )}
                </div>
              </div>
            ) : (
              posts.map((post) => {
                const isLiked = likedPostIds.has(post.id);
                const isOwner = user?.uid === post.userId;
                const isFollowing = followingIds.includes(post.userId);

                return (
                  <article
                    key={post.id}
                    className="bg-[#171719] border border-white/10 rounded-2xl overflow-hidden shadow-lg transition-all hover:border-white/20"
                  >
                    {/* Post Author Header */}
                    <div className="p-4 sm:p-5 flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Avatar */}
                        <button
                          type="button"
                          onClick={() => handleOpenProfile(post.userId)}
                          className="w-11 h-11 rounded-full overflow-hidden bg-neutral-800 border border-white/15 shrink-0 hover:ring-2 hover:ring-[#E10600] transition-all"
                        >
                          {post.userPhotoUrl ? (
                            <img
                              src={post.userPhotoUrl}
                              alt={post.userDisplayName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center font-bold text-white bg-gradient-to-tr from-neutral-800 to-neutral-700 uppercase">
                              {post.userDisplayName?.[0] || "A"}
                            </div>
                          )}
                        </button>

                        {/* Name, Handle, Time, Badge */}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => handleOpenProfile(post.userId)}
                              className="font-bold text-sm text-white hover:text-[#E10600] truncate transition-colors"
                            >
                              {post.userDisplayName}
                            </button>
                            {post.userUsername && (
                              <span className="text-xs text-neutral-400 font-mono">
                                @{post.userUsername}
                              </span>
                            )}
                            <span className="text-[11px] text-neutral-500 font-mono">
                              • {formatTimeAgo(post.createdAt)}
                            </span>
                          </div>

                          {/* Category and Linked Challenge */}
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <span className="text-[10px] font-semibold tracking-wider uppercase px-2 py-0.5 rounded bg-white/5 text-neutral-300 border border-white/10">
                              {post.category}
                            </span>
                            {post.challengeTitle && (
                              <span className="text-[10px] font-semibold tracking-wider px-2 py-0.5 rounded bg-[#E10600]/15 text-red-400 border border-[#E10600]/30 flex items-center gap-1">
                                <Trophy className="w-3 h-3 text-[#E10600]" />
                                {post.challengeTitle}
                                {post.challengeDayNumber ? ` • Day ${post.challengeDayNumber}` : ""}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Header Right Actions: Follow Button & More Menu */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        {user && !isOwner && (
                          <button
                            type="button"
                            onClick={() => handleToggleFollow(post.userId, post.userDisplayName)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                              isFollowing
                                ? "bg-white/10 text-neutral-300 hover:bg-white/15"
                                : "bg-[#E10600] text-white hover:bg-red-700"
                            }`}
                          >
                            {isFollowing ? (
                              <>
                                <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Following</span>
                              </>
                            ) : (
                              <>
                                <UserPlus className="w-3.5 h-3.5" />
                                <span>Follow</span>
                              </>
                            )}
                          </button>
                        )}

                        {/* More Menu Dropdown trigger (tap-to-toggle for reliable mobile UX) */}
                        <div className="relative">
                          <button
                            type="button"
                            aria-label="Post actions"
                            aria-expanded={openPostMenuId === post.id}
                            onClick={() =>
                              setOpenPostMenuId((prev) => (prev === post.id ? null : post.id))
                            }
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 cursor-pointer"
                          >
                            <span className="text-lg leading-none">•••</span>
                          </button>
                          {openPostMenuId === post.id && (
                            <>
                              <button
                                type="button"
                                aria-label="Close menu"
                                onClick={() => setOpenPostMenuId(null)}
                                className="fixed inset-0 z-20 cursor-default"
                              />
                              <div className="absolute right-0 top-full mt-1 w-48 bg-[#0D0D0E] border border-white/15 rounded-xl shadow-2xl py-1 z-30">
                                {isOwner || user?.role === "admin" ? (
                                  <button
                                    type="button"
                                    onClick={() => handleDeletePost(post.id)}
                                    className="w-full min-h-[40px] text-left px-3.5 py-2 text-xs text-red-400 hover:bg-red-500/10 flex items-center gap-2 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                    Delete Post
                                  </button>
                                ) : null}

                                {!isOwner && user && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={sendingPingToUid === post.userId}
                                      onClick={() =>
                                        void handleSendPartnerPing(post.userId, post.userDisplayName)
                                      }
                                      className="w-full min-h-[40px] text-left px-3.5 py-2 text-xs text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-2 cursor-pointer disabled:opacity-60"
                                    >
                                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                                      Ping Check-In
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenPostMenuId(null);
                                        handleOpenReportDialog(post);
                                      }}
                                      className="w-full min-h-[40px] text-left px-3.5 py-2 text-xs text-amber-400 hover:bg-amber-500/10 flex items-center gap-2 cursor-pointer"
                                    >
                                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                      Report Post
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleBlockAthlete(post.userId, post.userDisplayName)}
                                      className="w-full min-h-[40px] text-left px-3.5 py-2 text-xs text-neutral-300 hover:bg-white/5 flex items-center gap-2 cursor-pointer"
                                    >
                                      <UserX className="w-3.5 h-3.5 shrink-0" />
                                      Block Athlete
                                    </button>
                                  </>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Post Content Body */}
                    {post.content && (
                      <div className="px-4 sm:px-5 pb-3">
                        <p className="text-sm text-neutral-200 leading-relaxed whitespace-pre-wrap font-normal">
                          {post.content}
                        </p>
                      </div>
                    )}

                    {/* Post Media: Image */}
                    {(post.imageUrl || post.mediaItems?.[0]?.type === "image") && (
                      <div className="w-full bg-black border-y border-white/5 overflow-hidden max-h-[560px] flex items-center justify-center">
                        <img
                          src={post.mediaItems?.find((m) => m.type === "image")?.thumbUrl || post.imageUrl}
                          alt="Athlete community photo"
                          loading="lazy"
                          decoding="async"
                          className="w-full h-auto max-h-[560px] object-contain"
                        />
                      </div>
                    )}

                    {/* Post Media: Video */}
                    {post.videoUrl && (
                      <div className="w-full bg-black border-y border-white/5 overflow-hidden max-h-[560px]">
                        <video
                          src={post.videoUrl}
                          poster={post.mediaItems?.find((m) => m.type === "video")?.posterUrl || undefined}
                          controls
                          playsInline
                          preload={post.mediaItems?.find((m) => m.type === "video")?.posterUrl ? "none" : "metadata"}
                          className="w-full h-auto max-h-[560px] object-contain mx-auto"
                        />
                      </div>
                    )}

                    {/* Post Media: Voice Note Audio */}
                    {post.audioUrl && (
                      <div className="px-4 sm:px-5 py-3 border-y border-white/5 bg-[#0D0D0E]/60">
                        <div className="flex items-center gap-3 bg-[#171719] p-3 rounded-xl border border-white/10">
                          <div className="w-9 h-9 rounded-full bg-[#E10600]/20 border border-[#E10600]/40 flex items-center justify-center shrink-0">
                            <Mic className="w-4 h-4 text-[#E10600]" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between text-xs mb-1">
                              <span className="font-semibold text-neutral-300 uppercase tracking-wider text-[10px]">
                                Athlete Voice Note
                              </span>
                              {post.audioDurationSec && (
                                <span className="text-neutral-400 font-mono text-[11px]">
                                  {Math.floor(post.audioDurationSec / 60)}:
                                  {String(post.audioDurationSec % 60).padStart(2, "0")}
                                </span>
                              )}
                            </div>
                            <audio
                              src={post.audioUrl}
                              controls
                              preload="none"
                              className="w-full h-8 brightness-90 filter invert-[0.9] hue-rotate-180"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Action Bar: Like, Comment, Share */}
                    <div className="px-4 sm:px-5 py-3 flex items-center justify-between border-t border-white/5 text-xs text-neutral-400">
                      <div className="flex items-center gap-5">
                        {/* Like Button */}
                        <button
                          type="button"
                          onClick={() => handleToggleLike(post)}
                          className={`flex items-center gap-1.5 font-medium transition-colors ${
                            isLiked
                              ? "text-[#E10600]"
                              : "hover:text-white text-neutral-400"
                          }`}
                        >
                          <Heart
                            className={`w-4 h-4 transition-transform active:scale-125 ${
                              isLiked ? "fill-[#E10600] text-[#E10600]" : ""
                            }`}
                          />
                          <span className="font-mono text-xs">
                            {post.likeCount ?? post.likes?.length ?? 0}
                          </span>
                        </button>

                        {/* Comment Button */}
                        <button
                          type="button"
                          onClick={() => handleOpenComments(post)}
                          className="flex items-center gap-1.5 hover:text-white transition-colors"
                        >
                          <MessageSquare className="w-4 h-4" />
                          <span className="font-mono text-xs">
                            {post.commentCount ?? post.comments?.length ?? 0}
                          </span>
                        </button>
                      </div>

                      {/* Native Share / Copy Link */}
                      <button
                        type="button"
                        onClick={() => handleSharePost(post)}
                        className="flex items-center gap-1.5 hover:text-white transition-colors"
                        title="Share post"
                      >
                        <Share2 className="w-4 h-4" />
                        <span className="text-xs">Share</span>
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* ADMIN MODERATION DESK TAB */}
        {/* ================================================================= */}
        {activeTab === "moderation" && user?.role === "admin" && (
          <div className="space-y-4">
            <div className="bg-[#171719] border border-white/10 rounded-2xl p-5 shadow-xl">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="w-5 h-5 text-[#E10600]" />
                  <h3 className="font-bold text-sm uppercase tracking-wider text-white">
                    Community Moderation Reports Desk
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={loadAdminReports}
                  className="text-xs text-neutral-400 hover:text-white flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Refresh
                </button>
              </div>

              {loadingReports ? (
                <div className="py-12 flex justify-center">
                  <Loader2 className="w-6 h-6 text-[#E10600] animate-spin" />
                </div>
              ) : reportsList.length === 0 ? (
                <div className="text-center py-12 text-neutral-400 text-xs font-mono">
                  All community posts are clean. Zero open moderation reports!
                </div>
              ) : (
                <div className="divide-y divide-white/10">
                  {reportsList.map((rep) => (
                    <div key={rep.reportId} className="py-4 space-y-2 text-xs">
                      <div className="flex items-center justify-between text-neutral-400">
                        <span className="text-amber-400 font-semibold uppercase tracking-wider">
                          Reason: {rep.reason}
                        </span>
                        <span>{formatTimeAgo(rep.createdAt)}</span>
                      </div>
                      <div className="bg-[#0D0D0E] p-3 rounded-lg border border-white/5 space-y-1">
                        <p className="text-neutral-300 font-mono text-[11px]">
                          Reported snippet: "{rep.postSnippet}"
                        </p>
                        {rep.note && (
                          <p className="text-neutral-400 italic">Reporter note: {rep.note}</p>
                        )}
                        <p className="text-neutral-500 text-[10px]">
                          Author ID: {rep.postAuthorId} • Reported by: {rep.reporterName || rep.reporterId}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleAdminResolveReport(rep.reportId, "delete_post", rep.postId)}
                          className="px-3 py-1.5 rounded-lg bg-red-600/30 text-red-300 border border-red-500/40 hover:bg-red-600 hover:text-white font-semibold transition-all text-[11px]"
                        >
                          Delete Offending Post
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdminResolveReport(rep.reportId, "dismiss")}
                          className="px-3 py-1.5 rounded-lg bg-white/10 text-neutral-300 hover:bg-white/20 font-semibold transition-all text-[11px]"
                        >
                          Dismiss Report
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* CREATE POST MODAL / STUDIO */}
      {/* =================================================================== */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#171719] border border-white/15 rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-5 h-5 text-[#E10600]" />
                <h3 className="font-bold text-base uppercase tracking-wider text-white">
                  Share Workout or Update
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!submittingPost) {
                    setShowCreateModal(false);
                    removeSelectedMedia();
                  }
                }}
                className="text-neutral-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePostSubmit} className="space-y-4">
              {/* Category Picker */}
              <div>
                <label className="block text-xs font-semibold text-neutral-300 uppercase tracking-wider mb-1.5">
                  Category
                </label>
                <select
                  value={postCategory}
                  onChange={(e) => setPostCategory(e.target.value as CommunityCategory)}
                  className="w-full bg-[#0D0D0E] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#E10600]"
                >
                  {CATEGORIES.filter((c) => c.value !== "All").map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Challenge Tag Linkage */}
              <div>
                <label className="block text-xs font-semibold text-neutral-300 uppercase tracking-wider mb-1.5">
                  Link Flagship Challenge (Optional)
                </label>
                <select
                  value={selectedChallengeId}
                  onChange={(e) => setSelectedChallengeId(e.target.value)}
                  className="w-full bg-[#0D0D0E] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#E10600]"
                >
                  <option value="">No Challenge Linked</option>
                  {customChallenges.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      🏆 {ch.title} ({ch.durationDays} Days)
                    </option>
                  ))}
                </select>
              </div>

              {/* Text Caption Input */}
              <div>
                <label className="block text-xs font-semibold text-neutral-300 uppercase tracking-wider mb-1.5">
                  Caption & Description
                </label>
                <textarea
                  rows={4}
                  placeholder="What did you conquer today? Share your sets, personal bests, nutrition wins, or form questions..."
                  value={postContent}
                  onChange={(e) => setPostContent(e.target.value)}
                  className="w-full bg-[#0D0D0E] border border-white/10 rounded-xl p-3.5 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-[#E10600] resize-none"
                />
              </div>

              {/* Media Attachments Toolbar: Photo, Video, Voice Note */}
              <div className="space-y-3 pt-1">
                <span className="block text-xs font-semibold text-neutral-400 uppercase tracking-wider">
                  Attach Media or Record Voice
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  {/* Photo Upload Button */}
                  <label className="cursor-pointer px-3.5 py-2 rounded-xl bg-[#0D0D0E] border border-white/10 hover:border-white/20 text-neutral-300 hover:text-white text-xs font-medium flex items-center gap-2 transition-all">
                    <ImageIcon className="w-4 h-4 text-emerald-400" />
                    <span>Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleMediaFileSelect(e, "image")}
                      className="hidden"
                    />
                  </label>

                  {/* Video Upload Button */}
                  <label className="cursor-pointer px-3.5 py-2 rounded-xl bg-[#0D0D0E] border border-white/10 hover:border-white/20 text-neutral-300 hover:text-white text-xs font-medium flex items-center gap-2 transition-all">
                    <Film className="w-4 h-4 text-sky-400" />
                    <span>Short Video</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime"
                      onChange={(e) => handleMediaFileSelect(e, "video")}
                      className="hidden"
                    />
                  </label>

                  {/* Voice Note Button */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isRecordingAudio) stopAudioRecording();
                      else startAudioRecording();
                    }}
                    className={`px-3.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 transition-all ${
                      isRecordingAudio
                        ? "bg-red-600 text-white border-red-500 animate-pulse"
                        : "bg-[#0D0D0E] border-white/10 hover:border-white/20 text-neutral-300 hover:text-white"
                    }`}
                  >
                    <Mic className={`w-4 h-4 ${isRecordingAudio ? "text-white" : "text-[#E10600]"}`} />
                    <span>{isRecordingAudio ? `Recording (${audioElapsed}s)...` : "Voice Note"}</span>
                  </button>
                </div>

                {/* Voice Note Active Recording Bar */}
                {isRecordingAudio && (
                  <div className="bg-[#0D0D0E] p-3 rounded-xl border border-red-500/40 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-3 h-3 rounded-full bg-red-600 animate-ping" />
                      <span className="text-xs font-mono text-red-400">
                        Recording: {Math.floor(audioElapsed / 60)}:
                        {String(audioElapsed % 60).padStart(2, "0")} / 03:00
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={stopAudioRecording}
                        className="px-3 py-1 bg-[#E10600] text-white rounded-lg text-xs font-semibold flex items-center gap-1"
                      >
                        <Square className="w-3 h-3" /> Stop
                      </button>
                      <button
                        type="button"
                        onClick={cancelAudioRecording}
                        className="p-1 text-neutral-400 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Selected Media Preview Bar */}
                {mediaPreviewUrl && !isRecordingAudio && (
                  <div className="relative bg-[#0D0D0E] rounded-xl border border-white/10 p-2 overflow-hidden">
                    {mediaType === "image" && (
                      <img
                        src={mediaPreviewUrl}
                        alt="Upload preview"
                        className="w-full h-44 object-cover rounded-lg"
                      />
                    )}
                    {mediaType === "video" && (
                      <video
                        src={mediaPreviewUrl}
                        controls
                        className="w-full h-44 object-contain rounded-lg"
                      />
                    )}
                    {mediaType === "audio" && audioResult && (
                      <div className="p-3 flex items-center gap-3">
                        <Mic className="w-5 h-5 text-[#E10600]" />
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-neutral-200 truncate">
                            Voice Note ({audioResult.durationSec}s)
                          </p>
                          <audio
                            src={mediaPreviewUrl}
                            controls
                            className="w-full h-8 mt-1 brightness-90 filter invert-[0.9]"
                          />
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      aria-label="Remove media"
                      onClick={removeSelectedMedia}
                      className="absolute top-3 right-3 p-1.5 rounded-full bg-black/75 text-white hover:bg-black"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Upload Progress Bar */}
                {submittingPost && uploadProgress > 0 && uploadProgress < 100 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex justify-between text-[11px] text-neutral-400">
                      <span>{uploadStatusText}</span>
                      <span className="font-mono">{uploadProgress}%</span>
                    </div>
                    <div className="w-full bg-[#0D0D0E] h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-[#E10600] h-full transition-all duration-200"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Submit Button */}
              <div className="pt-2 flex items-center justify-end gap-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    removeSelectedMedia();
                  }}
                  disabled={submittingPost}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-neutral-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPost || (!postContent.trim() && !mediaFile && !audioResult)}
                  className="px-6 py-2.5 rounded-xl bg-[#E10600] hover:bg-red-700 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-2 shadow-lg disabled:opacity-50"
                >
                  {submittingPost ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Publishing...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Post to Community</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* COMMENTS DRAWER / MODAL */}
      {/* =================================================================== */}
      {activeCommentPost && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-[#171719] border border-white/15 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col max-h-[85vh] sm:max-h-[80vh] overflow-hidden">
            {/* Drawer Header */}
            <div className="p-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-white uppercase tracking-wider">
                  Comments & Feedback
                </h3>
                <p className="text-[11px] text-neutral-400">
                  {commentsList.length} {commentsList.length === 1 ? "comment" : "comments"}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close comments"
                onClick={() => setActiveCommentPost(null)}
                className="text-neutral-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Comments List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
              {loadingComments ? (
                <div className="py-12 flex justify-center">
                  <Loader2 className="w-6 h-6 text-[#E10600] animate-spin" />
                </div>
              ) : commentsList.length === 0 ? (
                <div className="py-12 text-center text-xs text-neutral-500 font-mono">
                  No comments yet. Start the conversation!
                </div>
              ) : (
                commentsList.map((cmt) => (
                  <div
                    key={cmt.id}
                    className={`flex items-start gap-3 text-xs ${
                      cmt.parentId ? "pl-7 border-l-2 border-white/10" : ""
                    }`}
                  >
                    <div className="w-7 h-7 rounded-full bg-neutral-800 overflow-hidden shrink-0 border border-white/10">
                      {cmt.userPhotoUrl ? (
                        <img src={cmt.userPhotoUrl} alt={cmt.userDisplayName} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[10px] font-bold text-white">
                          {cmt.userDisplayName?.[0] || "A"}
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0 bg-[#0D0D0E] p-3 rounded-xl border border-white/5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-white">{cmt.userDisplayName}</span>
                          {cmt.replyToDisplayName && (
                            <span className="text-[10px] text-red-400">
                              replying to {cmt.replyToDisplayName}
                            </span>
                          )}
                          <span className="text-[10px] text-neutral-500 font-mono">
                            • {formatTimeAgo(cmt.createdAt)}
                          </span>
                        </div>
                        {user && (user.uid === cmt.userId || user.role === "admin") && (
                          <button
                            type="button"
                            aria-label="Delete comment"
                            onClick={() => handleDeleteComment(cmt.id)}
                            className="text-neutral-500 hover:text-red-400 p-0.5"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <p className="text-neutral-200 text-xs leading-relaxed">{cmt.content}</p>
                      {user && (
                        <button
                          type="button"
                          onClick={() => setReplyingTo({ id: cmt.id, name: cmt.userDisplayName })}
                          className="text-[10px] font-semibold text-neutral-400 hover:text-white pt-1"
                        >
                          Reply
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Comment Input Footer */}
            {user ? (
              <form onSubmit={handleAddCommentSubmit} className="p-3 border-t border-white/10 bg-[#0D0D0E] space-y-2">
                {replyingTo && (
                  <div className="flex items-center justify-between text-[11px] bg-white/5 px-3 py-1 rounded-lg text-neutral-300">
                    <span>Replying to <b className="text-white">@{replyingTo.name}</b></span>
                    <button
                      type="button"
                      aria-label="Cancel reply"
                      onClick={() => setReplyingTo(null)}
                      className="text-neutral-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder={replyingTo ? `Write a reply to @${replyingTo.name}...` : "Leave supportive athlete feedback..."}
                    value={commentInput}
                    onChange={(e) => setCommentInput(e.target.value)}
                    className="flex-1 bg-[#171719] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-[#E10600]"
                  />
                  <button
                    type="submit"
                    disabled={submittingComment || !commentInput.trim()}
                    className="p-2.5 rounded-xl bg-[#E10600] text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-4 border-t border-white/10 bg-[#0D0D0E] text-center text-xs text-neutral-400">
                Please sign in to join the conversation.
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* ATHLETE COMMUNITY PROFILE MODAL */}
      {/* =================================================================== */}
      {viewingProfileUid && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#171719] border border-white/15 rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-5 my-8">
            <div className="flex items-center justify-between">
              <span className="text-xs uppercase tracking-wider text-neutral-400 font-mono">
                Athlete Profile Card
              </span>
              <button
                type="button"
                onClick={() => setViewingProfileUid(null)}
                className="text-neutral-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingProfile ? (
              <div className="py-12 flex justify-center">
                <Loader2 className="w-6 h-6 text-[#E10600] animate-spin" />
              </div>
            ) : profileData ? (
              <div className="space-y-4">
                {/* Avatar & Display Header */}
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full overflow-hidden bg-neutral-800 border-2 border-[#E10600] shrink-0">
                    {profileData.photoURL ? (
                      <img src={profileData.photoURL} alt={profileData.displayName} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xl font-bold text-white">
                        {profileData.displayName?.[0] || "A"}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="font-bold text-base text-white truncate">{profileData.displayName}</h4>
                    {profileData.username && (
                      <p className="text-xs text-neutral-400 font-mono">@{profileData.username}</p>
                    )}
                    <span className="inline-block mt-1 text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-white/10 text-neutral-300">
                      {profileData.badge || "Verified Athlete"}
                    </span>
                  </div>
                </div>

                {/* Follower Stats Bar */}
                <div className="grid grid-cols-3 gap-2 bg-[#0D0D0E] p-3 rounded-xl border border-white/5 text-center">
                  <div>
                    <span className="block font-bold text-sm text-white font-mono">{profileData.postsCount}</span>
                    <span className="text-[10px] text-neutral-400 uppercase">Posts</span>
                  </div>
                  <div>
                    <span className="block font-bold text-sm text-white font-mono">{profileData.followersCount}</span>
                    <span className="text-[10px] text-neutral-400 uppercase">Followers</span>
                  </div>
                  <div>
                    <span className="block font-bold text-sm text-white font-mono">{profileData.followingCount}</span>
                    <span className="text-[10px] text-neutral-400 uppercase">Following</span>
                  </div>
                </div>

                {/* Bio & Interests Section */}
                {!editingBio ? (
                  <div className="space-y-3 bg-[#0D0D0E] p-4 rounded-xl border border-white/5">
                    <div>
                      <span className="block text-[10px] uppercase tracking-wider text-neutral-500 font-bold mb-1">
                        Athlete Bio
                      </span>
                      <p className="text-xs text-neutral-200 leading-relaxed">
                        {profileData.bio || "Crushing fitness goals daily at ALEXFITNESSHUB."}
                      </p>
                    </div>

                    {profileData.fitnessInterests && profileData.fitnessInterests.length > 0 && (
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider text-neutral-500 font-bold mb-1.5">
                          Fitness Focus
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {profileData.fitnessInterests.map((interest, i) => (
                            <span
                              key={i}
                              className="text-[10px] px-2 py-0.5 rounded bg-white/5 text-neutral-300 border border-white/10"
                            >
                              {interest}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3 bg-[#0D0D0E] p-4 rounded-xl border border-white/10">
                    <div>
                      <label className="block text-[10px] uppercase tracking-wider text-neutral-400 font-bold mb-1">
                        Edit Bio
                      </label>
                      <textarea
                        rows={3}
                        value={editBioText}
                        onChange={(e) => setEditBioText(e.target.value)}
                        className="w-full bg-[#171719] border border-white/10 rounded-lg p-2.5 text-xs text-white focus:outline-none focus:border-[#E10600]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase tracking-wider text-neutral-400 font-bold mb-1">
                        Fitness Interests (comma separated)
                      </label>
                      <input
                        type="text"
                        value={editInterestsText}
                        onChange={(e) => setEditInterestsText(e.target.value)}
                        className="w-full bg-[#171719] border border-white/10 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-[#E10600]"
                      />
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingBio(false)}
                        className="px-3 py-1.5 rounded-lg text-xs text-neutral-400 hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveProfileEdits}
                        className="px-4 py-1.5 rounded-lg bg-[#E10600] text-white text-xs font-bold"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                )}

                {/* Profile Modal Action Buttons */}
                <div className="pt-2 flex items-center justify-between gap-3">
                  {user && user.uid === viewingProfileUid ? (
                    !editingBio && (
                      <button
                        type="button"
                        onClick={() => setEditingBio(true)}
                        className="w-full py-2.5 bg-white/10 hover:bg-white/15 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit Bio & Interests
                      </button>
                    )
                  ) : user ? (
                    <button
                      type="button"
                      onClick={() => handleToggleFollow(profileData.userId, profileData.displayName)}
                      className={`w-full py-2.5 text-xs font-bold uppercase tracking-wider rounded-xl transition-all ${
                        followingIds.includes(profileData.userId)
                          ? "bg-white/10 text-white hover:bg-white/20"
                          : "bg-[#E10600] text-white hover:bg-red-700 shadow-lg"
                      }`}
                    >
                      {followingIds.includes(profileData.userId) ? "Unfollow Athlete" : "Follow Athlete"}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* IN-APP NOTIFICATIONS MODAL / DRAWER */}
      {/* =================================================================== */}
      {showNotifications && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#171719] border border-white/15 rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-4 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-[#E10600]" />
                <h3 className="font-bold text-sm text-white uppercase tracking-wider">
                  Community Notifications
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close notifications"
                onClick={() => setShowNotifications(false)}
                className="text-neutral-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {notifications.length === 0 ? (
                <div className="py-12 text-center text-xs text-neutral-500 font-mono">
                  No community notifications right now.
                </div>
              ) : (
                notifications.map((notif) => (
                  <div
                    key={notif.id}
                    className={`p-3 rounded-xl border flex items-start gap-3 transition-all ${
                      notif.read
                        ? "bg-[#0D0D0E] border-white/5 text-neutral-400"
                        : "bg-[#0D0D0E] border-[#E10600]/30 text-white"
                    }`}
                  >
                    <div className="w-8 h-8 rounded-full overflow-hidden bg-neutral-800 shrink-0 border border-white/10">
                      {notif.senderPhotoUrl ? (
                        <img src={notif.senderPhotoUrl} alt={notif.senderName} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center font-bold text-xs text-white">
                          {notif.senderName?.[0] || "A"}
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0 text-xs space-y-0.5">
                      <p className="leading-snug">
                        <strong className="text-white">{notif.senderName}</strong>{" "}
                        {notif.type === "like"
                          ? "liked your community post."
                          : notif.type === "comment"
                          ? "commented on your post."
                          : notif.type === "reply"
                          ? "replied to your comment."
                          : notif.type === "repost"
                          ? "reposted your post."
                          : notif.type === "save"
                          ? "saved your post."
                          : notif.type === "share"
                          ? "shared your post."
                          : notif.type === "partner_ping"
                          ? "sent you a training check-in ping!"
                          : notif.type === "partner_ping_reply"
                          ? "checked in back with you!"
                          : "started following you."}
                      </p>
                      {notif.commentText && (
                        <p className="text-neutral-300 italic text-[11px] leading-snug">
                          "{notif.commentText}"
                        </p>
                      )}
                      {notif.type === "partner_ping" && user && (
                        <button
                          type="button"
                          disabled={sendingPingToUid === notif.senderId}
                          onClick={() =>
                            void handleSendPartnerPing(notif.senderId, notif.senderName, {
                              isReply: true,
                              message: "I'm locked in! Checked in for today.",
                            })
                          }
                          className="mt-1.5 min-h-[34px] px-3 rounded-lg bg-[#E10600] hover:bg-red-700 text-white text-[10px] font-bold uppercase tracking-wider cursor-pointer disabled:opacity-60"
                        >
                          {sendingPingToUid === notif.senderId ? "Sending..." : "Check In Back"}
                        </button>
                      )}
                      <span className="block text-[10px] text-neutral-500 font-mono">
                        {formatTimeAgo(notif.createdAt)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* REPORT CONTENT MODAL */}
      {/* =================================================================== */}
      {reportingPost && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#171719] border border-white/15 rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-sm text-white uppercase tracking-wider">
                  Report Community Content
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReportingPost(null)}
                className="text-neutral-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitReportForm} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-neutral-300 uppercase tracking-wider mb-1.5">
                  Reason for Report
                </label>
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value as ReportReason)}
                  className="w-full bg-[#0D0D0E] border border-white/10 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-[#E10600]"
                >
                  {REPORT_REASON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-neutral-300 uppercase tracking-wider mb-1.5">
                  Additional Details
                </label>
                <textarea
                  rows={3}
                  placeholder="Explain why this content violates community guidelines..."
                  value={reportNote}
                  onChange={(e) => setReportNote(e.target.value)}
                  className="w-full bg-[#0D0D0E] border border-white/10 rounded-xl p-3 text-white focus:outline-none focus:border-[#E10600] resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setReportingPost(null)}
                  className="px-4 py-2 rounded-xl text-neutral-400 hover:text-white font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReport}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-black font-bold uppercase tracking-wider"
                >
                  {submittingReport ? "Sending..." : "Submit Report"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* IN-APP CONFIRMATION MODAL (replaces window.confirm) */}
      {/* =================================================================== */}
      {confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!confirmBusy) setConfirmAction(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#171719] border border-white/15 rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
                {confirmAction.type === "delete_post" ? (
                  <Trash2 className="w-5 h-5" />
                ) : (
                  <UserX className="w-5 h-5" />
                )}
              </div>
              <div className="space-y-1 min-w-0">
                <h3 className="text-sm font-black text-white uppercase tracking-wide">
                  {confirmAction.type === "delete_post" ? "Delete Post?" : "Block Athlete?"}
                </h3>
                <p className="text-xs text-neutral-300 leading-relaxed">
                  {confirmAction.type === "delete_post"
                    ? "This post will be removed from the community feed permanently."
                    : `Block ${confirmAction.targetName || "this athlete"}? You will no longer see their posts or comments.`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmAction(null)}
                className="min-h-[42px] px-4 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-200 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void handleConfirmModalAction()}
                className="min-h-[42px] px-5 rounded-xl bg-[#E10600] hover:bg-red-700 text-white text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-60"
              >
                {confirmBusy
                  ? "Working..."
                  : confirmAction.type === "delete_post"
                    ? "Delete"
                    : "Block"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TRAINING PARTNER CHECK-IN PINGS MODAL */}
      {/* =================================================================== */}
      {showPartnerPingsModal && user && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[55] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowPartnerPingsModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#171719] border border-white/15 rounded-t-3xl sm:rounded-3xl max-w-md w-full max-h-[82vh] flex flex-col shadow-2xl overflow-hidden"
          >
            <div className="bg-gradient-to-r from-[#E10600] via-[#D32F2F] to-[#B71C1C] px-5 py-4 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <Sparkles className="w-5 h-5 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-sm font-black uppercase tracking-wider leading-tight">
                    Training Partner Check-In Pings
                  </h3>
                  <p className="text-[11px] text-white/90 leading-snug">
                    Send a 1-tap accountability nudge for today&apos;s workout.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close partner pings"
                onClick={() => setShowPartnerPingsModal(false)}
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-neutral-400">
                  Pick a quick nudge message
                </p>
                <div className="space-y-1.5">
                  {PARTNER_PING_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setSelectedPingPreset(preset)}
                      className={`w-full min-h-[40px] text-left px-3.5 py-2 rounded-xl border text-xs font-medium transition cursor-pointer ${
                        selectedPingPreset === preset
                          ? "bg-[#E10600]/15 border-[#E10600] text-white"
                          : "bg-[#0D0D0E] border-white/10 text-neutral-300 hover:border-white/25"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[10px] font-black uppercase tracking-wider text-neutral-400">
                  Ping an athlete from the feed
                </p>
                {(() => {
                  const uniquePartners = Array.from(
                    new Map(
                      posts
                        .filter((p) => p.userId && p.userId !== user.uid)
                        .map((p) => [
                          p.userId,
                          {
                            uid: p.userId,
                            name: p.userDisplayName || "Athlete",
                            photo: p.userPhotoUrl,
                            isFollowing: followingIds.includes(p.userId),
                          },
                        ])
                    ).values()
                  );
                  if (uniquePartners.length === 0) {
                    return (
                      <div className="p-4 rounded-xl bg-[#0D0D0E] border border-dashed border-white/10 text-xs text-neutral-400 text-center">
                        No other athletes in this feed yet. Once athletes post, you can ping them right here.
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-2">
                      {uniquePartners.slice(0, 12).map((partner) => (
                        <div
                          key={partner.uid}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#0D0D0E] border border-white/10"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-full overflow-hidden bg-neutral-800 shrink-0 border border-white/10 flex items-center justify-center text-xs font-bold text-white">
                              {partner.photo ? (
                                <img
                                  src={partner.photo}
                                  alt={partner.name}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                partner.name[0]?.toUpperCase() || "A"
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate">
                                {partner.name}
                              </p>
                              <p className="text-[10px] text-neutral-400">
                                {partner.isFollowing ? "Following" : "Community Athlete"}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={sendingPingToUid === partner.uid}
                            onClick={() => void handleSendPartnerPing(partner.uid, partner.name)}
                            className="shrink-0 min-h-[38px] px-3.5 rounded-xl bg-[#E10600] hover:bg-red-700 text-white text-[11px] font-black uppercase tracking-wider cursor-pointer disabled:opacity-60"
                          >
                            {sendingPingToUid === partner.uid ? "Sending..." : "Ping"}
                          </button>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
