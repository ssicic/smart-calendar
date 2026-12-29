// Data hook for goals to keep up with. Every change writes to the database and
// then reloads from it. `week` is only a signal: it's a new object whenever
// something on the calendar changed, so done sessions show up here too.
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  deleteTrackedGoal,
  insertTrackedGoal,
  loadDoneBlocks,
  loadTrackedGoals,
  loadTrackedLogs,
  reorderTrackedGoals,
  setTrackedLog,
  updateTrackedGoal,
  type DoneBlock,
  type TrackedGoal,
} from "../db/trackedStore";
import type { Db } from "../db/weekStore";
import { calendarDays, movedOrder } from "./tracked";

let counter = 0;
const newId = () => `t${Date.now().toString(36)}${counter++}`;

/** A goal with the days it was done: all of them, and those that come from the calendar. */
export interface GoalWithDays {
  goal: TrackedGoal;
  days: Set<string>;
  fromCalendar: Set<string>;
}

export function useTrackedGoals(db: Db, week: unknown, todayKey: string) {
  const [goals, setGoals] = useState<TrackedGoal[]>([]);
  const [logs, setLogs] = useState<Map<string, Set<string>>>(new Map());
  const [blocks, setBlocks] = useState<DoneBlock[]>([]);

  const refresh = useCallback(async () => {
    const [g, l, b] = [await loadTrackedGoals(db), await loadTrackedLogs(db), await loadDoneBlocks(db)];
    setGoals(g);
    setLogs(l);
    setBlocks(b);
  }, [db]);

  useEffect(() => {
    refresh().catch(console.error);
  }, [refresh, week]);

  const list = useMemo<GoalWithDays[]>(
    () =>
      goals.map((goal) => {
        const fromCalendar = calendarDays(goal, blocks);
        return { goal, fromCalendar, days: new Set([...fromCalendar, ...(logs.get(goal.id) ?? [])]) };
      }),
    [goals, logs, blocks],
  );

  const run = async (work: Promise<void>) => {
    await work;
    await refresh();
  };

  return {
    list,
    add: (g: Omit<TrackedGoal, "id" | "startedOn" | "archived">) =>
      run(insertTrackedGoal(db, { ...g, id: newId(), startedOn: todayKey, archived: false })),
    change: (g: TrackedGoal) => run(updateTrackedGoal(db, g)),
    remove: (id: string) => run(deleteTrackedGoal(db, id)),
    toggle: (id: string, day: string) => run(setTrackedLog(db, id, day, !logs.get(id)?.has(day))),
    reorder: (id: string, dir: -1 | 1) => run(reorderTrackedGoals(db, movedOrder(goals, id, dir))),
  };
}
