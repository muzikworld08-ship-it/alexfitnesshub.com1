export type StrengthCategory = "upper" | "lower" | "calisthenics" | "conditioning";

export type RankingMetric = "1rm" | "reps" | "time_asc" | "weight_reps" | "skips";

export type VerificationStatus = "pending" | "verified" | "rejected" | "deleted";

export type StrengthPeriod = "all_time" | "weekly" | "monthly";

export interface StrengthLevelBands {
  beginner: string;
  intermediate: string;
  advanced: string;
  note: "Approximate guide";
}

export interface StrengthExercise {
  id: string;
  name: string;
  category: StrengthCategory;
  metric: RankingMetric;
  unitLabel: string;
  safetyNote: string;
  description: string;
  levelBands: StrengthLevelBands;
  enabled: boolean;
  evidenceThreshold?: number;
}

export interface StrengthRecord {
  id: string;
  userId: string;
  username: string;
  userPhotoUrl?: string;
  gender?: "male" | "female" | "unspecified";
  exerciseId: string;
  exerciseName: string;
  category: StrengthCategory;
  metric: RankingMetric;
  weightKg?: number | null;
  reps?: number | null;
  durationSec?: number | null;
  bodyweightKg?: number | null;
  score: number;
  estimated1RM?: number | null;
  displayValue: string;
  dedupeKey: string;
  evidenceUrl?: string | null;
  evidenceType?: "image" | "video" | null;
  notes?: string;
  verificationStatus: VerificationStatus;
  rejectionReason?: string;
  deleteReason?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  submittedAt: string;
  dateKey: string;
  flaggedImplausible?: boolean;
}

export interface StrengthLeaderboardRow {
  id: string;
  exerciseId: string;
  category: StrengthCategory;
  period: StrengthPeriod;
  userId: string;
  username: string;
  userPhotoUrl?: string;
  gender?: "male" | "female" | "unspecified";
  bestScore: number;
  previousScore?: number;
  improvement?: number;
  displayValue: string;
  metric: RankingMetric;
  recordId: string;
  verifiedAt: string;
  badgeTitle?: string;
}

export interface FitnessCompetition {
  id: string;
  title: string;
  description: string;
  exerciseId: string;
  exerciseName: string;
  category: StrengthCategory;
  metric: RankingMetric;
  rules: string;
  startDate: string;
  endDate: string;
  status: "upcoming" | "active" | "closed";
  winnerUserIds?: string[];
  createdBy?: string;
  createdAt: string;
}

export interface CompetitionEntry {
  id: string;
  competitionId: string;
  userId: string;
  username: string;
  userPhotoUrl?: string;
  recordId?: string;
  score: number;
  displayValue: string;
  status: "joined" | "submitted" | "verified" | "removed";
  submittedAt?: string;
}

export interface StrengthAchievement {
  id: string;
  userId: string;
  username: string;
  badgeId: string;
  badgeTitle: string;
  description: string;
  exerciseId?: string;
  competitionId?: string;
  awardedAt: string;
  awardedBy?: string;
  revoked?: boolean;
}

export interface StrengthVerificationLogEntry {
  id: string;
  recordId: string;
  targetUserId: string;
  action: "approve" | "reject" | "soft_delete" | "award_badge" | "revoke_badge" | "close_competition";
  reason?: string;
  actorUid: string;
  actorEmail?: string;
  createdAt: string;
}

export interface StrengthSettings {
  requireEvidenceAboveKg: number;
  requireEvidenceAboveReps: number;
  dailySubmissionLimit: number;
}
