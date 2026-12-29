import { beforeEach, describe, expect, it } from "vitest";
import { nodeDb } from "./nodeDb";
import {
  deleteTrackedGoal,
  insertTrackedGoal,
  loadDoneBlocks,
  loadTrackedGoals,
  loadTrackedLogs,
  reorderTrackedGoals,
  setTrackedLog,
  updateTrackedGoal,
  type TrackedGoal,
} from "./trackedStore";
import { deleteEvent, deleteItem, migrate } from "./weekStore";

const W = "2026-10-19";
const gym: TrackedGoal = {
  id: "g1", title: "Workout", priority: "core", targetPerWeek: 2, matchText: "Workout", startedOn: W, archived: false,
};
const guitar: TrackedGoal = { ...gym, id: "g2", title: "Guitar", priority: "log", matchText: "" };

let db: ReturnType<typeof nodeDb>;
beforeEach(async () => {
  db = nodeDb();
  await migrate(db);
  await insertTrackedGoal(db, gym);
  await insertTrackedGoal(db, guitar);
});

describe("trackedStore", () => {
  it("saves changes and the order", async () => {
    await updateTrackedGoal(db, { ...gym, priority: "focus", targetPerWeek: 3 });
    await reorderTrackedGoals(db, ["g2", "g1"]);
    expect(await loadTrackedGoals(db)).toEqual([guitar, { ...gym, priority: "focus", targetPerWeek: 3 }]);
  });

  it("archiving keeps the ticked days, deleting removes them", async () => {
    await setTrackedLog(db, "g1", W, true);
    await setTrackedLog(db, "g1", W, true); // twice is fine
    await updateTrackedGoal(db, { ...gym, archived: true });
    expect((await loadTrackedGoals(db))[0]!.archived).toBe(true);
    expect((await loadTrackedLogs(db)).get("g1")).toEqual(new Set([W]));
    await deleteTrackedGoal(db, "g1");
    expect(await loadTrackedGoals(db)).toEqual([guitar]);
    expect((await loadTrackedLogs(db)).size).toBe(0);
  });

  it("unticks a day", async () => {
    await setTrackedLog(db, "g1", W, true);
    await setTrackedLog(db, "g1", W, false);
    expect((await loadTrackedLogs(db)).size).toBe(0);
  });

  it("finds done sessions and events, at the time they had that week", async () => {
    db.raw.exec(`
      INSERT INTO flexible_items (id, title, duration_min, times_per_week, priority) VALUES ('i', 'Workout', 60, 2, 3);
      INSERT INTO placements (id, week_start, item_id, start_min, end_min, state) VALUES
        ('a', '${W}', 'i', 510, 570, 'done'), ('b', '${W}', 'i', 1950, 2010, 'kept');
      INSERT INTO events (id, kind, title, start_min, end_min) VALUES
        ('e', 'fixed', 'Spanish class', 2490, 2570), ('n', 'fixed', 'Not done', 0, 60);
      INSERT INTO event_exceptions (event_id, week_start, start_min, end_min) VALUES ('e', '${W}', 3930, 4010);
      INSERT INTO event_done (event_id, week_start) VALUES ('e', '${W}');
    `);
    expect(await loadDoneBlocks(db)).toEqual([
      { title: "Workout", weekStart: W, startMin: 510 },
      { title: "Spanish class", weekStart: W, startMin: 3930 },
    ]);
  });

  it("deleting from the calendar keeps the days a goal was done", async () => {
    db.raw.exec(`
      INSERT INTO flexible_items (id, title, duration_min, times_per_week, priority) VALUES ('i', 'Workout', 60, 2, 3);
      INSERT INTO placements (id, week_start, item_id, start_min, end_min, state) VALUES
        ('a', '${W}', 'i', 510, 570, 'done'), ('b', '${W}', 'i', 1950, 2010, 'kept');
      INSERT INTO events (id, kind, title, start_min, end_min) VALUES ('e', 'fixed', 'Workout class', 4830, 4890);
      INSERT INTO event_done (event_id, week_start) VALUES ('e', '${W}');
    `);
    await deleteItem(db, "i");
    await deleteEvent(db, "e");
    expect(await loadDoneBlocks(db)).toEqual([]);
    expect(await loadTrackedLogs(db)).toEqual(new Map([["g1", new Set([W, "2026-10-22"])]]));
  });
});
