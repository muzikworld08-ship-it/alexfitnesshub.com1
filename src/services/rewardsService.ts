import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import {
  db,
  handleFirestoreError,
  OperationType,
  waitForVerifiedFirebaseUid,
} from "../lib/firebase";

export interface ConsistencyRewardState {
  userId: string;
  xp: number;
  level: number;
  currentStreak: number;
  longestStreak: number;
  totalCheckIns: number;
  unlockedBadges: string[];
}

export interface RewardBadgeDef {
  id: string;
  title: string;
  desc: string;
  minStreak?: number;
  minCheckIns?: number;
  minXp?: number;
}

export const CONSISTENCY_BADGES: RewardBadgeDef[] = [
  { id: "first_step", title: "First Check-In", desc: "Completed your first logged day.", minCheckIns: 1 },
  { id: "week_steady", title: "7-Day Rhythm", desc: "Kept a 7-day consistency streak.", minStreak: 7 },
  { id: "two_week_focus", title: "14-Day Focus", desc: "Two steady weeks of showing up.", minStreak: 14 },
  { id: "consistency_champion", title: "Consistency Champion", desc: "Reached a 30-day habit streak or 50 check-ins.", minStreak: 30 },
  { id: "xp_builder", title: "Level 5 Athlete", desc: "Earned 500 consistency XP.", minXp: 500 },
];

export function computeLevelFromXp(xp: number): { level: number; nextLevelXp: number; progressPct: number } {
  const safeXp = Math.max(0, Math.floor(xp));
  const level = Math.floor(safeXp / 100) + 1;
  const intoLevel = safeXp % 100;
  return { level, nextLevelXp: level * 100, progressPct: intoLevel };
}

export async function loadUserRewards(userId: string): Promise<ConsistencyRewardState> {
  const fallback: ConsistencyRewardState = {
    userId,
    xp: 0,
    level: 1,
    currentStreak: 0,
    longestStreak: 0,
    totalCheckIns: 0,
    unlockedBadges: [],
  };
  if (!userId) return fallback;
  const verifiedUid = await waitForVerifiedFirebaseUid(userId);
  if (!verifiedUid) return fallback;
  try {
    const snap = await getDoc(doc(db, "user_rewards", verifiedUid));
    if (!snap.exists()) return fallback;
    const d = snap.data() as Partial<ConsistencyRewardState>;
    const xp = Number(d.xp) || 0;
    return {
      userId,
      xp,
      level: computeLevelFromXp(xp).level,
      currentStreak: Number(d.currentStreak) || 0,
      longestStreak: Number(d.longestStreak) || 0,
      totalCheckIns: Number(d.totalCheckIns) || 0,
      unlockedBadges: Array.isArray(d.unlockedBadges) ? d.unlockedBadges.map(String) : [],
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `user_rewards/${userId}`);
    return fallback;
  }
}

export async function awardConsistencyXp(
  userId: string,
  xpDelta: number,
  streakCount?: number
): Promise<ConsistencyRewardState> {
  const current = await loadUserRewards(userId);
  const xp = Math.max(0, current.xp + Math.max(0, Math.floor(xpDelta)));
  const currentStreak = streakCount !== undefined ? Math.max(0, streakCount) : current.currentStreak;
  const longestStreak = Math.max(current.longestStreak, currentStreak);
  const totalCheckIns = current.totalCheckIns + 1;
  const unlocked = new Set(current.unlockedBadges);

  CONSISTENCY_BADGES.forEach((b) => {
    if (b.minCheckIns && totalCheckIns >= b.minCheckIns) unlocked.add(b.id);
    if (b.minStreak && longestStreak >= b.minStreak) unlocked.add(b.id);
    if (b.minXp && xp >= b.minXp) unlocked.add(b.id);
  });
  if (totalCheckIns >= 50) unlocked.add("consistency_champion");

  const next: ConsistencyRewardState = {
    userId,
    xp,
    level: computeLevelFromXp(xp).level,
    currentStreak,
    longestStreak,
    totalCheckIns,
    unlockedBadges: Array.from(unlocked),
  };

  const verifiedUid = await waitForVerifiedFirebaseUid(userId);
  if (!verifiedUid) return next;
  try {
    await setDoc(
      doc(db, "user_rewards", verifiedUid),
      { ...next, userId: verifiedUid, updatedAt: serverTimestamp() },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `user_rewards/${verifiedUid}`);
  }
  return next;
}
