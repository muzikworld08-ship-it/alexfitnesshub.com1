import React, { useEffect, useMemo, useRef, useState } from "react";
import { CornerDownRight, Loader2, Send, Trash2, X } from "lucide-react";
import { formatLocalTime } from "../../services/dateTimeService";
import { registerOverlayBackHandler } from "../../utils/backNavigation";
import type { CommunityCommentItem, CommunityPost } from "../../types";

interface SocialCommentsModalProps {
  post: CommunityPost | null;
  comments: CommunityCommentItem[];
  loading: boolean;
  currentUserId?: string;
  isAdmin?: boolean;
  submitting: boolean;
  onClose: () => void;
  onSubmitComment: (content: string, replyTo?: { id: string; name: string; userId?: string }) => Promise<void>;
  onDeleteComment: (commentId: string) => Promise<void>;
}

export function SocialCommentsModal({
  post,
  comments,
  loading,
  currentUserId,
  isAdmin = false,
  submitting,
  onClose,
  onSubmitComment,
  onDeleteComment,
}: SocialCommentsModalProps) {
  const [text, setText] = useState("");
  const [replyTarget, setReplyTarget] = useState<{ id: string; name: string; userId?: string } | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!post) return;
    setText("");
    setReplyTarget(null);
    return registerOverlayBackHandler("social-comments-modal", () => {
      onClose();
      return true;
    });
  }, [post, onClose]);

  const { topLevelComments, repliesByParent } = useMemo(() => {
    const top: CommunityCommentItem[] = [];
    const byParent = new Map<string, CommunityCommentItem[]>();
    const ids = new Set(comments.map((c) => c.id));

    for (const c of comments) {
      if (c.parentId && ids.has(c.parentId)) {
        const list = byParent.get(c.parentId) || [];
        list.push(c);
        byParent.set(c.parentId, list);
      } else {
        top.push(c);
      }
    }
    return { topLevelComments: top, repliesByParent: byParent };
  }, [comments]);

  if (!post) return null;

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || submitting) return;
    await onSubmitComment(trimmed, replyTarget || undefined);
    setText("");
    setReplyTarget(null);
  };

  const renderCommentItem = (c: CommunityCommentItem, isReply = false) => {
    const canDelete = Boolean(isAdmin || (currentUserId && c.userId === currentUserId));
    const initial = (c.userDisplayName || c.userUsername || "A").charAt(0).toUpperCase();

    return (
      <div
        key={c.id}
        className={`flex items-start gap-2.5 ${isReply ? "pl-8 sm:pl-10 pt-2" : "pt-3"}`}
      >
        {c.userPhotoUrl ? (
          <img
            src={c.userPhotoUrl}
            alt={c.userDisplayName}
            referrerPolicy="no-referrer"
            className={`${isReply ? "w-7 h-7" : "w-8 h-8"} rounded-full object-cover border border-[var(--line)] shrink-0 mt-0.5`}
          />
        ) : (
          <div
            className={`${isReply ? "w-7 h-7 text-[10px]" : "w-8 h-8 text-xs"} rounded-full bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] font-black flex items-center justify-center shrink-0 mt-0.5`}
          >
            {initial}
          </div>
        )}

        <div className="min-w-0 flex-1 bg-[var(--surface-2)] border border-[var(--line)] rounded-2xl px-3 py-2.5 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              <span className="text-xs font-bold text-[var(--fg)] truncate">
                {c.userDisplayName || "Athlete"}
              </span>
              {c.userUsername && (
                <span className="text-[11px] text-[var(--fg-muted)] truncate">
                  @{c.userUsername.replace(/^@+/, "")}
                </span>
              )}
              <span className="text-[10px] text-[var(--fg-muted)]">
                • {formatLocalTime(c.createdAt)}
              </span>
            </div>

            {canDelete && (
              <button
                type="button"
                onClick={() => void onDeleteComment(c.id)}
                aria-label="Delete comment"
                className="p-1 text-[var(--fg-muted)] hover:text-[#E10600] cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {c.replyToDisplayName && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--primary)]">
              <CornerDownRight className="w-3 h-3" />
              Replying to {c.replyToDisplayName}
            </span>
          )}

          <p className="text-xs sm:text-[13px] text-[var(--fg)] leading-relaxed whitespace-pre-wrap break-words afh-selectable">
            {c.content}
          </p>

          {currentUserId && !isReply && (
            <div className="pt-0.5">
              <button
                type="button"
                onClick={() => {
                  setReplyTarget({
                    id: c.id,
                    name: c.userDisplayName || c.userUsername || "Athlete",
                    userId: c.userId,
                  });
                  inputRef.current?.focus();
                }}
                className="text-[11px] font-bold text-[var(--fg-muted)] hover:text-[var(--primary)] cursor-pointer"
              >
                Reply
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
      data-no-tab-swipe="true"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Post comments"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg h-[82dvh] sm:h-[75dvh] bg-[var(--surface)] text-[var(--fg)] border-t sm:border border-[var(--line)] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden"
        style={{
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-10 h-1 rounded-full bg-[var(--line)]" />
        </div>

        <header className="px-4 sm:px-5 py-3 border-b border-[var(--line)] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
              Comments ({comments.length})
            </h3>
            <p className="text-[11px] text-[var(--fg-muted)] truncate">
              {post.userDisplayName}&apos;s update
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comments"
            className="w-10 h-10 rounded-full bg-[var(--surface-2)] hover:bg-[var(--line)] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4 divide-y divide-[var(--line)]/60">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-[var(--fg-muted)]">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--primary)]" />
              <span>Loading conversation...</span>
            </div>
          ) : topLevelComments.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-bold text-[var(--fg)]">No comments yet</p>
              <p className="text-xs text-[var(--fg-muted)]">
                Be the first athlete to encourage or ask a question.
              </p>
            </div>
          ) : (
            topLevelComments.map((comment) => {
              const replies = repliesByParent.get(comment.id) || [];
              return (
                <div key={comment.id} className="pb-3">
                  {renderCommentItem(comment, false)}
                  {replies.map((rep) => renderCommentItem(rep, true))}
                </div>
              );
            })
          )}
        </div>

        {/* Sticky Reply & Input Footer */}
        <form
          onSubmit={handleFormSubmit}
          className="px-4 py-3 border-t border-[var(--line)] bg-[var(--surface)] space-y-2 shrink-0"
        >
          {replyTarget && (
            <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-[var(--primary)]/10 text-xs">
              <span className="font-semibold text-[var(--primary)] truncate">
                Replying to {replyTarget.name}
              </span>
              <button
                type="button"
                onClick={() => setReplyTarget(null)}
                className="text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {currentUserId ? (
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                maxLength={600}
                value={text}
                onChange={(e) => setText(e.target.value)}
                disabled={submitting}
                placeholder={replyTarget ? `Reply to ${replyTarget.name}...` : "Add a comment..."}
                className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] focus:border-[var(--primary)] focus:outline-none text-xs sm:text-sm text-[var(--fg)]"
              />
              <button
                type="submit"
                disabled={!text.trim() || submitting}
                aria-label="Send comment"
                className="afh-btn-red-glow min-w-[44px] min-h-[44px] px-4 rounded-xl flex items-center justify-center gap-1.5 text-xs font-bold cursor-pointer disabled:opacity-45 shrink-0"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
              </button>
            </div>
          ) : (
            <p className="text-xs text-center text-[var(--fg-muted)] py-1">
              Sign in to comment on athlete updates.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

export default SocialCommentsModal;
