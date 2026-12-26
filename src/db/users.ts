import { desc, eq } from "drizzle-orm";
import { db } from "./index.ts";
import { users, workoutEntries } from "./schema.ts";

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName || null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(displayName ? { displayName } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error("Database user upsert failed:", error);
    throw new Error("Database query failed. Please try again later.", { cause: error });
  }
}

export async function getWorkoutEntriesForFirebaseUid(uid: string) {
  try {
    return await db
      .select({
        id: workoutEntries.id,
        exerciseId: workoutEntries.exerciseId,
        exerciseName: workoutEntries.exerciseName,
        setsCompleted: workoutEntries.setsCompleted,
        totalWeightKg: workoutEntries.totalWeightKg,
        durationSeconds: workoutEntries.durationSeconds,
        date: workoutEntries.date,
        notes: workoutEntries.notes,
        createdAt: workoutEntries.createdAt,
      })
      .from(workoutEntries)
      .innerJoin(users, eq(workoutEntries.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(workoutEntries.createdAt));
  } catch (error) {
    console.error("Database query failed:", error);
    throw new Error("Database query failed. Please try again later.", { cause: error });
  }
}

export async function createWorkoutEntryForFirebaseUid(
  uid: string,
  email: string,
  payload: {
    exerciseId: string;
    exerciseName: string;
    setsCompleted: number;
    totalWeightKg: number;
    durationSeconds: number;
    date: string;
    notes?: string | null;
  }
) {
  try {
    const userRow = await getOrCreateUser(uid, email);
    const inserted = await db
      .insert(workoutEntries)
      .values({
        userId: userRow.id,
        exerciseId: payload.exerciseId,
        exerciseName: payload.exerciseName,
        setsCompleted: Math.max(0, Math.round(payload.setsCompleted)),
        totalWeightKg: Math.max(0, Math.round(payload.totalWeightKg)),
        durationSeconds: Math.max(0, Math.round(payload.durationSeconds)),
        date: payload.date,
        notes: payload.notes || null,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error("Database insert failed:", error);
    throw new Error("Database query failed. Please try again later.", { cause: error });
  }
}
