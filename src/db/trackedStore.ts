// Goals to keep up with and the days they were done (tables tracked_goals and
// tracked_logs, DB v27). Year and month goals are separate, see goalsStore.ts.
import { calendarDays } from "../ui/tracked";
import type { Db } from "./weekStore";

/** core: the few that matter most; focus: one extra for now; log: no target, just noted. */
export type Priority = "core" | "focus" | "log";

export interface TrackedGoal {
  id: string;
  title: string;
  priority: Priority;
  /** Days a week to aim for (not used for "log"). */
  targetPerWeek: number;
  /** Done calendar blocks with this in their title count too; "" = none. */
  matchText: string;
  /** "YYYY-MM-DD". */
  startedOn: string;
  archived: boolean;
}

/** A done block on the calendar: its week and start (minutes since Monday 00:00). */
export interface DoneBlock {
  title: string;
  weekStart: string;
  startMin: number;
}

interface Row {
  id: string;
  title: string;
  priority: Priority;
  target_per_week: number;
  match_text: string;
  started_on: string;
  archived: number;
}

export async function loadTrackedGoals(db: Db): Promise<TrackedGoal[]> {
  const rows = await db.getAllAsync<Row>("SELECT * FROM tracked_goals ORDER BY position, rowid", []);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    priority: r.priority,
    targetPerWeek: r.target_per_week,
    matchText: r.match_text,
    startedOn: r.started_on,
    archived: r.archived === 1,
  }));
}

export async function insertTrackedGoal(db: Db, g: TrackedGoal): Promise<void> {
  await db.runAsync(
    `INSERT INTO tracked_goals (id, title, priority, target_per_week, match_text, started_on, archived, position)
     VALUES (?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM tracked_goals))`,
    [g.id, g.title, g.priority, g.targetPerWeek, g.matchText, g.startedOn, g.archived ? 1 : 0],
  );
}

/** Saves a changed goal (also archiving it and bringing it back). */
export async function updateTrackedGoal(db: Db, g: TrackedGoal): Promise<void> {
  await db.runAsync(
    "UPDATE tracked_goals SET title = ?, priority = ?, target_per_week = ?, match_text = ?, archived = ? WHERE id = ?",
    [g.title, g.priority, g.targetPerWeek, g.matchText, g.archived ? 1 : 0, g.id],
  );
}

/** Saves the order: `ids` is every goal, first to last. */
export async function reorderTrackedGoals(db: Db, ids: string[]): Promise<void> {
  await db.withTransactionAsync(async () => {
    for (const [i, id] of ids.entries()) await db.runAsync("UPDATE tracked_goals SET position = ? WHERE id = ?", [i, id]);
  });
}

/** Deletes a goal and the days ticked for it. Nothing on the calendar changes. */
export async function deleteTrackedGoal(db: Db, id: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM tracked_logs WHERE goal_id = ?", [id]);
    await db.runAsync("DELETE FROM tracked_goals WHERE id = ?", [id]);
  });
}

/** Days ticked by hand, per goal id. */
export async function loadTrackedLogs(db: Db): Promise<Map<string, Set<string>>> {
  const rows = await db.getAllAsync<{ goal_id: string; day: string }>("SELECT goal_id, day FROM tracked_logs", []);
  const logs = new Map<string, Set<string>>();
  for (const r of rows) logs.set(r.goal_id, (logs.get(r.goal_id) ?? new Set()).add(r.day));
  return logs;
}

export async function setTrackedLog(db: Db, goalId: string, day: string, done: boolean): Promise<void> {
  if (done) await db.runAsync("INSERT OR IGNORE INTO tracked_logs (goal_id, day) VALUES (?, ?)", [goalId, day]);
  else await db.runAsync("DELETE FROM tracked_logs WHERE goal_id = ? AND day = ?", [goalId, day]);
}

/**
 * Everything marked done on the calendar: sessions, events and routines.
 * `ownerId`: only those of one flexible item or event.
 */
export async function loadDoneBlocks(db: Db, ownerId: string | null = null): Promise<DoneBlock[]> {
  const rows = await db.getAllAsync<{ title: string; week_start: string; start_min: number }>(
    `SELECT f.title, p.week_start, p.start_min
     FROM placements p JOIN flexible_items f ON f.id = p.item_id
     WHERE p.state = 'done' AND (? IS NULL OR f.id = ?)
     UNION ALL
     SELECT e.title, d.week_start, COALESCE(x.start_min, e.start_min)
     FROM event_done d JOIN events e ON e.id = d.event_id
     LEFT JOIN event_exceptions x ON x.event_id = d.event_id AND x.week_start = d.week_start
     WHERE ? IS NULL OR e.id = ?`,
    [ownerId, ownerId, ownerId, ownerId],
  );
  return rows.map((r) => ({ title: r.title, weekStart: r.week_start, startMin: r.start_min }));
}

/**
 * Call before deleting an item or event from the calendar: the days it was
 * done are written down for the goals they count for, so progress stays.
 * Runs inside the caller's transaction.
 */
export async function keepGoalDays(db: Db, ownerId: string): Promise<void> {
  const blocks = await loadDoneBlocks(db, ownerId);
  if (blocks.length === 0) return;
  for (const goal of await loadTrackedGoals(db))
    for (const day of calendarDays(goal, blocks)) await setTrackedLog(db, goal.id, day, true);
}
