import { relations } from "drizzle-orm";
import { integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(),
  email: text("email").notNull(),
  displayName: text("display_name"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const workoutEntries = pgTable("workout_entries", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .references(() => users.id)
    .notNull(),
  exerciseId: text("exercise_id").notNull(),
  exerciseName: text("exercise_name").notNull(),
  setsCompleted: integer("sets_completed").notNull().default(0),
  totalWeightKg: integer("total_weight_kg").notNull().default(0),
  durationSeconds: integer("duration_seconds").notNull().default(0),
  date: text("date").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const usersRelations = relations(users, ({ many }) => ({
  workoutEntries: many(workoutEntries),
}));

export const workoutEntriesRelations = relations(workoutEntries, ({ one }) => ({
  author: one(users, {
    fields: [workoutEntries.userId],
    references: [users.id],
  }),
}));

export const communityAnalytics = pgTable("community_analytics", {
  id: serial("id").primaryKey(),
  metricDate: text("metric_date").notNull(),
  totalPosts: integer("total_posts").default(0),
  totalComments: integer("total_comments").default(0),
  totalLikes: integer("total_likes").default(0),
  totalReports: integer("total_reports").default(0),
  activeAthletes: integer("active_athletes").default(0),
  createdAt: timestamp("created_at").defaultNow(),
});

