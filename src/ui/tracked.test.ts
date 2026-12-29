import { describe, expect, it } from "vitest";
import type { TrackedGoal } from "../db/trackedStore";
import {
  calendarDays, coreLine, countIn, monthCounts, movedOrder, periodAt, progressText, targetFor, titleMatches, tooMuchNote,
  trackedNameProblem,
} from "./tracked";

const goal = (over: Partial<TrackedGoal> = {}): TrackedGoal => ({
  id: "g", title: "Spanish", priority: "core", targetPerWeek: 4, matchText: "Spanish", startedOn: "2027-01-01", archived: false, ...over,
});
const TODAY = "2027-03-17"; // a Wednesday

describe("periodAt", () => {
  it("gives the week, month and year around today, and earlier ones", () => {
    expect(periodAt("week", 0, TODAY)).toMatchObject({ from: "2027-03-15", to: "2027-03-21" });
    expect(periodAt("week", -1, TODAY).from).toBe("2027-03-08");
    expect(periodAt("month", 0, TODAY)).toEqual({ from: "2027-03-01", to: "2027-03-31", label: "March 2027" });
    expect(periodAt("month", -1, TODAY).to).toBe("2027-02-28");
    expect(periodAt("month", -3, TODAY).label).toBe("December 2026");
    expect(periodAt("year", -1, TODAY)).toEqual({ from: "2026-01-01", to: "2026-12-31", label: "2026" });
  });
});

describe("what counts", () => {
  it("matches whole words, any case", () => {
    expect(titleMatches("Spanish class", "spanish")).toBe(true);
    expect(titleMatches("Homework (Spanish)", "Spanish")).toBe(true);
    expect(titleMatches("Reading list", "read")).toBe(false);
    expect(titleMatches("Anything", "  ")).toBe(false);
  });

  it("turns done blocks into days, once per day", () => {
    const days = calendarDays(goal(), [
      { title: "Spanish class", weekStart: "2027-03-15", startMin: 24 * 60 + 1050 },
      { title: "Spanish homework", weekStart: "2027-03-15", startMin: 24 * 60 + 1200 },
      { title: "Workout", weekStart: "2027-03-15", startMin: 510 },
    ]);
    expect([...days]).toEqual(["2027-03-16"]);
  });

  it("counts days in a period, and per month of a year", () => {
    const days = new Set(["2026-12-31", "2027-02-28", "2027-03-01", "2027-03-31"]);
    expect(countIn(days, periodAt("month", 0, TODAY))).toBe(2);
    expect(monthCounts(days, "2027").slice(0, 4)).toEqual([0, 1, 2, 0]);
  });
});

describe("targetFor", () => {
  const month = periodAt("month", 0, TODAY);
  it("is the weekly target for a week, and scaled up for a month", () => {
    expect(targetFor(goal(), "week", periodAt("week", 0, TODAY))).toBe(4);
    expect(targetFor(goal(), "month", month)).toBe(18); // 4 × 31 / 7
  });
  it("only asks for the part of the month since the goal began", () => {
    expect(targetFor(goal({ startedOn: "2027-03-25" }), "month", month)).toBe(4);
    expect(targetFor(goal({ startedOn: "2027-04-02" }), "month", month)).toBeUndefined();
  });
  it("asks nothing of just-log goals or a whole year", () => {
    expect(targetFor(goal({ priority: "log" }), "week", periodAt("week", 0, TODAY))).toBeUndefined();
    expect(targetFor(goal(), "year", periodAt("year", 0, TODAY))).toBeUndefined();
  });
});

describe("words and order", () => {
  it("says progress plainly", () => {
    expect(progressText(3, 4)).toBe("3 of 4 days");
    expect(progressText(0, 1)).toBe("0 of 1 day");
    expect(progressText(1, undefined)).toBe("1 day");
  });
  it("checks names, and points to the archive", () => {
    const goals = [goal(), goal({ id: "s", title: "Sewing", archived: true })];
    expect(trackedNameProblem(" ", goals)).toBeDefined();
    expect(trackedNameProblem("spanish", goals)).toContain("already");
    expect(trackedNameProblem("spanish", goals, "g")).toBeUndefined();
    expect(trackedNameProblem("sewing", goals)).toContain("archive");
  });
  it("only notes too much, not counting archived goals", () => {
    const focus = (id: string, archived = false) => goal({ id, priority: "focus", archived });
    expect(tooMuchNote([focus("a"), focus("b", true)])).toBeUndefined();
    expect(tooMuchNote([focus("a"), focus("b")])).toContain("One focus");
    expect(tooMuchNote(["a", "b", "c", "d"].map((id) => goal({ id })))).toContain("4 core");
  });
  it("moves a goal within its priority", () => {
    const goals = [goal({ id: "a" }), goal({ id: "x", priority: "log" }), goal({ id: "b" })];
    expect(movedOrder(goals, "b", -1)).toEqual(["b", "x", "a"]);
    expect(movedOrder(goals, "a", -1)).toEqual(["a", "x", "b"]);
  });
  it("sums up core goals in one line", () => {
    const goals = [goal(), goal({ id: "l", title: "Guitar", priority: "log" })];
    expect(coreLine(goals, () => new Set(["2027-03-16"]), periodAt("week", 0, TODAY))).toBe("Spanish 1/4");
  });
});
