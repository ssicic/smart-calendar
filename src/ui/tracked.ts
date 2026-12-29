// Rules for goals to keep up with: which days count, progress per week, month
// and year, and gentle notes. Pure, no React.
import type { DoneBlock, Priority, TrackedGoal } from "../db/trackedStore";
import { addMonths, addWeeks, dateKey, dayKey, monthTitle, weekRange, weekStartOf } from "./weekDate";

export const PRIORITIES: { value: Priority; label: string; hint: string }[] = [
  { value: "core", label: "Core", hint: "The few that matter most. In a busy week, keep only these." },
  { value: "focus", label: "Focus", hint: "One extra for now. Swap it whenever you like." },
  { value: "log", label: "Just log", hint: "No target. Note it when it happens." },
];

export type PeriodKind = "week" | "month" | "year";

/** A stretch of days, first and last included, "YYYY-MM-DD". */
export interface Period {
  from: string;
  to: string;
  label: string;
}

/** The week, month or year `offset` steps from today's (-1 = the one before). */
export function periodAt(kind: PeriodKind, offset: number, todayKey: string): Period {
  const [y = 1970, m = 1, d = 1] = todayKey.split("-").map(Number);
  if (kind === "week") {
    const start = addWeeks(weekStartOf(new Date(y, m - 1, d)), offset);
    return { from: start, to: dayKey(start, 6), label: weekRange(start) };
  }
  if (kind === "month") {
    const month = addMonths({ year: y, month: m - 1 }, offset);
    return {
      from: dateKey(new Date(month.year, month.month, 1)),
      to: dateKey(new Date(month.year, month.month + 1, 0)), // day 0 = the last day of the month before
      label: monthTitle(month),
    };
  }
  return { from: `${y + offset}-01-01`, to: `${y + offset}-12-31`, label: String(y + offset) };
}

const words = (text: string) => ` ${text.toLowerCase().replace(/[\s.,:;()/+&!?'"–-]+/g, " ").trim()} `;

/** Whether a block's title has the goal's words in it: "Spanish" is in "Spanish class", not in "Spanishly". */
export function titleMatches(title: string, matchText: string): boolean {
  const wanted = words(matchText);
  return wanted.trim() !== "" && words(title).includes(wanted);
}

/** The days a goal was done on the calendar. */
export function calendarDays(goal: TrackedGoal, blocks: DoneBlock[]): Set<string> {
  return new Set(
    blocks
      .filter((b) => titleMatches(b.title, goal.matchText))
      .map((b) => dayKey(b.weekStart, Math.floor(b.startMin / (24 * 60)))),
  );
}

/** Days done in a period. A day counts once, however often it was logged. */
export function countIn(days: Set<string>, p: Period): number {
  let n = 0;
  for (const d of days) if (d >= p.from && d <= p.to) n++;
  return n;
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;

/**
 * What to aim for in a period, or undefined when there's nothing to aim for:
 * "just log" goals, the whole year (that's for looking back), and time before
 * the goal began. A month a goal began in only counts from that day.
 */
export function targetFor(goal: TrackedGoal, kind: PeriodKind, p: Period): number | undefined {
  if (goal.priority === "log" || kind === "year" || goal.startedOn > p.to) return undefined;
  if (kind === "week") return goal.targetPerWeek;
  const from = goal.startedOn > p.from ? goal.startedOn : p.from;
  return Math.max(1, Math.round((goal.targetPerWeek * daysBetween(from, p.to)) / 7));
}

/** "3 of 4 days", "5 days", "1 day". */
export function progressText(count: number, target: number | undefined): string {
  if (target !== undefined) return `${count} of ${target} ${target === 1 ? "day" : "days"}`;
  return `${count} ${count === 1 ? "day" : "days"}`;
}

/** Days done in each month of a year (January first). */
export function monthCounts(days: Set<string>, year: string): number[] {
  const counts = Array<number>(12).fill(0);
  for (const d of days) if (d.startsWith(`${year}-`)) counts[Number(d.slice(5, 7)) - 1]!++;
  return counts;
}

export function trackedNameProblem(title: string, goals: TrackedGoal[], ownId?: string): string | undefined {
  const name = title.trim().toLowerCase();
  if (!name) return "Give the goal a name.";
  const same = goals.find((g) => g.id !== ownId && g.title.trim().toLowerCase() === name);
  if (!same) return undefined;
  return same.archived ? `"${same.title}" is in your archive. You can bring it back from there.` : `You already have "${same.title}".`;
}

/** A gentle note when a lot is going on at once; never a block. */
export function tooMuchNote(goals: TrackedGoal[]): string | undefined {
  const count = (p: Priority) => goals.filter((g) => !g.archived && g.priority === p).length;
  if (count("core") > 3) return `${count("core")} core goals is a lot. Could one be "Just log" for now?`;
  if (count("focus") > 1) return "One focus at a time is usually easier. The others can wait in the archive.";
  return undefined;
}

/** The ids in their new order after moving a goal past its neighbour of the same priority. */
export function movedOrder(goals: TrackedGoal[], id: string, dir: -1 | 1): string[] {
  const ids = goals.map((g) => g.id);
  const goal = goals.find((g) => g.id === id);
  const peers = goals.filter((g) => !g.archived && g.priority === goal?.priority).map((g) => g.id);
  const other = peers[peers.indexOf(id) + dir];
  if (!goal || goal.archived || !other) return ids;
  return ids.map((x) => (x === id ? other : x === other ? id : x));
}

/** One line for the Day view: "Spanish 3/4 · Workout 1/2", core goals only. */
export function coreLine(goals: TrackedGoal[], daysOf: (g: TrackedGoal) => Set<string>, week: Period): string {
  return goals
    .filter((g) => !g.archived && g.priority === "core")
    .map((g) => `${g.title} ${countIn(daysOf(g), week)}/${g.targetPerWeek}`)
    .join(" · ");
}
