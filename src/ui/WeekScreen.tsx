import { useSQLiteContext } from "expo-sqlite";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ItemActionsSheet } from "./ItemActionsSheet";
import { moveProblem } from "./itemActions";
import { EMPTY_FORM, formForSlot, parseQuickAdd, parseTime, type QuickAddForm } from "./quickAdd";
import { QuickAddSheet, type SheetSize } from "./QuickAddSheet";
import { SleepSheet } from "./SleepSheet";
import { dayLoads, totalMinutes, weekTotals } from "./dayLoad";
import { progress, progressLabel } from "./routines";
import { weekSummary } from "./weekItems";
import { reviewStats } from "./weekReview";
import { ReviewSheet } from "./ReviewSheet";
import { AiSuggestions } from "./AiSuggestions";
import { useAiReview } from "./useAiReview";
import { buildPlanRequest, findSession, formFromAdd, type Proposal } from "./planAgent";
import { PlanAgentSheet } from "./PlanAgentSheet";
import { MonthSummarySheet } from "./MonthSummarySheet";
import { BackupSheet } from "./BackupSheet";
import { HabitsRow } from "./HabitsRow";
import { HabitsSheet } from "./HabitsSheet";
import { habitReviewLines } from "./habits";
import { useHabits } from "./useHabits";
import { useMonthSummary } from "./useMonthSummary";
import { useWeather } from "./useWeather";
import { WeatherTag } from "./WeatherTag";
import { PlanSheet } from "./PlanSheet";
import { HistorySheet } from "./HistorySheet";
import { AskWeeksSheet } from "./AskWeeksSheet";
import { GoalsSheet } from "./GoalsSheet";
import { TrackedGoalsSheet } from "./TrackedGoalsSheet";
import { coreLine, periodAt } from "./tracked";
import { useTrackedGoals } from "./useTrackedGoals";
import { JourneySheet } from "./JourneySheet";
import { stepLabel } from "./journeys";
import { WeekPanelSheet } from "./WeekPanelSheet";
import { DayTodos } from "./DayTodos";
import { canAddFromLater, laterHeading } from "./later";
import { useWeek } from "./useWeek";
import { WeekGrid } from "./WeekGrid";
import { MonthView } from "./MonthView";
import {
  addMonths,
  addWeeks,
  dateKey,
  dayKey,
  dayDate,
  monthOfWeek,
  monthTitle,
  plannableFrom,
  stepDay,
  weekRange,
  weekStartOf,
  weeksBetween,
  type Month,
} from "./weekDate";
import { WeekView } from "./WeekView";
import { DAY_NAMES, clock, rowsByDay, type WeekRow } from "./weekRows";
import { YearView } from "./YearView";
import { Ionicons } from "@expo/vector-icons";
import { PointsNote } from "./PointsNote";
import { RewardsSheet } from "./RewardsSheet";
import { usePoints } from "./usePoints";
import { colors, font, radius, shadow } from "./theme";
import { useKeyboardLift } from "./keyboard";

type ViewMode = "day" | "calendar" | "list" | "month" | "year";
const VIEW_LABELS: Record<ViewMode, string> = {
  day: "Day",
  calendar: "Calendar",
  list: "Week",
  month: "Month",
  year: "Year",
};

/** `onDataReplaced`: after a backup import, the app rebuilds this screen from the new data. */
export function WeekScreen({ onDataReplaced }: { onDataReplaced?: () => void } = {}) {
  // The database opened by <SQLiteProvider> in App.tsx.
  const db = useSQLiteContext();
  // The week shown in Calendar/Week (its Monday). Starts on this week; the
  // arrows, Today, and taps in Month change it.
  const [weekStart, setWeekStart] = useState(() => weekStartOf(new Date()));
  // The month shown in Month, and the year shown in Year.
  const [month, setMonth] = useState<Month>(() => monthOfWeek(weekStartOf(new Date())));
  const [year, setYear] = useState(() => new Date().getFullYear());
  // The day shown in Day view (0 = Monday) of `weekStart`. Starts on today.
  const [day, setDay] = useState(() => (new Date().getDay() + 6) % 7);
  // The clock, refreshed every minute, so the red "now" line moves.
  const [now, setNow] = useState(() => new Date());
  // Suggestions only from today on (none in past weeks). Changes at midnight, not every minute.
  const earliestStart = plannableFrom(weekStart, now);
  const data = useWeek(db, weekStart, earliestStart);
  const { week, plan, queuedForNextWeek, sleep, windDownMin, add, act, move, changeSleep } = data;
  const { categories, groupActions, setRowCategory, rename } = data;
  const { routines, checks, addRoutine, editRoutine, removeRoutine, toggleStep } = data;
  const { weekItems, addWeekItem, changeWeekItem, removeWeekItem, later, addFromLater, removeLater } = data;
  const { movedOn, refresh, doneEvents, resize } = data;
  // Whole-week to-dos and goals (the "This week" panel) vs. to-dos for the day in Day view.
  const weeklyItems = useMemo(() => weekItems.filter((i) => i.day === null), [weekItems]);
  const dayTodos = useMemo(() => weekItems.filter((i) => i.day === day && i.kind === "todo"), [weekItems, day]);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [rewardsOpen, setRewardsOpen] = useState(false);
  const [journeysOpen, setJourneysOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [goalsOpen, setGoalsOpen] = useState(false); // year and month goals
  const [trackedOpen, setTrackedOpen] = useState(false); // goals to keep up with
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [habitsOpen, setHabitsOpen] = useState(false);
  // Going from one sheet to another: close the first, then open the next once
  // it's gone. Opening both in the same moment leaves the first one stuck on
  // screen on web.
  const switchSheet = (close: () => void, open: () => void) => {
    close();
    setTimeout(open, 350);
  };
  const { goals, planGoals, periods, addGoal, changeGoal, removeGoal, addWeekGoalFor } = data;
  const { goalSessions, checkGoalTime, makeTimeFor, stopGoalTime } = data;
  const { journeys, journeyStartsNextWeek, beginJourney, easierJourney, endJourney } = data;
  const { journeyCheckinRequest, acceptCheckin } = data;
  const { journeyQueue, applyBrainDump, startQueued, removeQueued } = data;
  const [panelOpen, setPanelOpen] = useState(false);
  // Groups by id, so blocks can look up their colour quickly.
  const groups = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  // The add form while it's open (undefined = closed). It lives here, not in
  // the sheet, because the calendar shows and edits its day and times too.
  const [adding, setAdding] = useState<QuickAddForm>();
  const [sheetSize, setSheetSize] = useState<SheetSize>("full");
  // If the open form's group was just deleted (in Manage groups), drop it.
  useEffect(() => {
    if (adding?.categoryId && !groups.has(adding.categoryId)) setAdding({ ...adding, categoryId: null });
  }, [adding, groups]);
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  const [tapped, setTapped] = useState<WeekRow>();
  const [saveError, setSaveError] = useState<string>();
  const [view, setView] = useState<ViewMode>("calendar");
  const [sleepTarget, setSleepTarget] = useState<{ day: number; field: "wake" | "bed" }>();

  // Swiping sideways over the calendar goes to the next/previous week (or
  // month, year). It only takes over clearly sideways moves, so scrolling up
  // and down, dragging blocks and the new-event handles keep working.
  // The page follows the finger (`slide` is how far it's pushed sideways). Let
  // go far or fast enough and it slides off, the next week loads and slides in
  // from the other side; otherwise it springs back.
  const stepRef = useRef<(n: number) => void>(() => {});
  const slide = useRef(new Animated.Value(0)).current;
  const widthRef = useRef(screenWidth);
  widthRef.current = screenWidth;
  const swipe = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 24 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
      onPanResponderMove: (_, g) => slide.setValue(g.dx),
      onPanResponderRelease: (_, g) => {
        const w = widthRef.current;
        const far = Math.abs(g.dx) >= Math.min(120, w / 4) || (Math.abs(g.dx) >= 40 && Math.abs(g.vx) > 0.5);
        if (!far) return springBack();
        const n = g.dx < 0 ? 1 : -1; // finger moved left: next
        Animated.timing(slide, { toValue: -n * w, duration: 140, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => {
          stepRef.current(n);
          slide.setValue(n * w); // the new page starts just off the other side…
          Animated.timing(slide, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
        });
      },
      onPanResponderTerminate: () => springBack(),
    }),
  ).current;
  function springBack() {
    Animated.spring(slide, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
  }
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer); // cleanup: stop the timer when the screen goes away
  }, []);
  const thisWeek = weekStartOf(now);
  // Points sync whenever the week reloads (anything ticked or done changes it).
  const points = usePoints(db, data.week, weekStart, thisWeek, dateKey(now));
  // Room for the keyboard, so a to-do typed near the bottom stays visible.
  const screenRef = useRef<View>(null);
  const keyboardLift = useKeyboardLift(screenRef);
  const ai = useAiReview(db, weekStart, dateKey(now), groups, () => data.refresh());
  // Suggestions belong to the week on screen: start fresh when it changes.
  useEffect(() => ai.reset(), [weekStart]); // eslint-disable-line react-hooks/exhaustive-deps
  const { forecast } = useWeather(db);
  const weatherFor = (d: number) => forecast[dayKey(weekStart, d)];
  const habits = useHabits(db, weekStart);
  const tracked = useTrackedGoals(db, data.week, dateKey(now));
  const monthSummary = useMonthSummary(db, month, thisWeek, dateKey(now), groups, summaryOpen);
  const today =
    thisWeek === weekStart
      ? { day: (now.getDay() + 6) % 7, minute: now.getHours() * 60 + now.getMinutes() }
      : undefined;

  const goalsLine = coreLine(
    tracked.list.map((x) => x.goal),
    (g) => tracked.list.find((x) => x.goal.id === g.id)!.days,
    periodAt("week", 0, dateKey(now)),
  );

  // Hooks must run on every render in the same order, so this comes before
  // the early return below. It copes with `week` being undefined.
  const days = useMemo(() => (week && plan ? rowsByDay(week, plan, doneEvents) : []), [week, plan, doneEvents]);
  const allRows = useMemo(() => days.flat(), [days]);

  // "Plan my week": the agent proposes, and each accepted proposal goes
  // through the same move / queue as a tap, with the same checks.
  const acceptProposal = async (p: Proposal): Promise<string | undefined> => {
    if (p.type === "add") {
      // Same parsing and saving as the quick-add form.
      const form = formFromAdd(p, categories);
      const parsed = form && parseQuickAdd(form, () => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
      if (!parsed?.ok) return parsed?.error ?? "This proposal is missing its days or times.";
      return add(parsed);
    }
    const row = findSession(allRows, p);
    if (!row) return "That session has changed since. Ask again for fresh ideas.";
    if (p.type === "skip") return act(row, "queue");
    if (p.start === null) return "This proposal has no new time.";
    // Same as "Change length": a routine this week only, a flexible item from this week on.
    if (p.type === "shorten") return p.end === null ? "This proposal has no new length." : resize(row, p.end - p.start);
    return move(row, Math.floor(p.start / (24 * 60)), p.start % (24 * 60));
  };
  // Progress on each routine block ("2/5", or ✓ when every step is ticked).
  const badges = useMemo(() => {
    const byId = new Map(routines.map((r) => [r.id, r]));
    const out = new Map<string, string>();
    for (const row of allRows) {
      const r = row.routineId ? byId.get(row.routineId) : undefined;
      if (r) out.set(row.id, progressLabel(progress(r.steps, checks, row.id)));
    }
    return out;
  }, [allRows, routines, checks]);
  // The week review's numbers (only worked out while it's open).
  const review = useMemo(
    () => (reviewOpen ? reviewStats(allRows, sleep, groups) : undefined),
    [reviewOpen, allRows, sleep, groups],
  );

  if (!week || !plan) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator />
      </View>
    );
  }

  const { capacity } = plan;
  // Planned = fixed events + flexible sessions (done ones too); rest blocks are time off.
  const { plannedMin, doneMin } = weekTotals(week, plan, doneEvents);
  const hours = (minutes: number) => Math.round(minutes / 6) / 10;
  const awakeMin = (week.settings.dayWindows ?? []).reduce((sum, w) => sum + (w.end - w.start), 0);
  const unplacedSessions = plan.unplaced.reduce((sum, u) => sum + u.missing, 0);

  const isWeekView = view === "day" || view === "calendar" || view === "list";
  // Flexible items made for goals, with this week's done sessions (counted, not ticked).
  const goalItems = week.items
    .filter((i) => i.goalId)
    .map((item) => ({
      item,
      doneThisWeek: plan.placements.filter((p) => p.itemId === item.id && p.state === "done").length,
    }));

  // The event being added, drawn on the calendar so its time can be dragged there.
  const draftStart = adding && parseTime(adding.startTime);
  const draftEnd = adding && parseTime(adding.endTime);
  const draft =
    adding &&
    adding.kind !== "flexible" &&
    adding.days.length > 0 &&
    draftStart !== undefined &&
    draftEnd !== undefined &&
    draftEnd > draftStart
      ? {
          days: adding.days,
          start: draftStart,
          end: draftEnd,
          title: adding.title,
          color: adding.categoryId ? groups.get(adding.categoryId)?.color : undefined,
        }
      : undefined;
  const currentMonth = monthOfWeek(thisWeek);
  const todayIndex = (now.getDay() + 6) % 7;
  const isCurrent =
    view === "day"
      ? weekStart === thisWeek && day === todayIndex
      : view === "month"
      ? month.year === currentMonth.year && month.month === currentMonth.month
      : view === "year"
        ? year === now.getFullYear()
        : weekStart === thisWeek;
  const weekOffset = weeksBetween(thisWeek, weekStart);
  // Day view: "Today", "Tomorrow", "Yesterday", else e.g. "Thursday 22.10.".
  const dayOffset = weekOffset * 7 + day - todayIndex;
  const dayTitle =
    dayOffset === 0
      ? "Today"
      : dayOffset === 1
        ? "Tomorrow"
        : dayOffset === -1
          ? "Yesterday"
          : `${DAY_NAMES[day]} ${dayDate(weekStart, day)}`;
  const dayLoad = dayLoads(week, plan, doneEvents)[day];
  const dayName = dayOffset === 0 ? "Today" : dayOffset === 1 ? "Tomorrow" : dayOffset === -1 ? "Yesterday" : (DAY_NAMES[day] ?? "");
  const title =
    view === "day"
      ? dayTitle
      : view === "month"
      ? monthTitle(month)
      : view === "year"
        ? String(year)
        : weekOffset === 0
          ? "This week"
          : weekOffset === 1
            ? "Next week"
            : weekOffset === -1
              ? "Last week"
              : weekRange(weekStart);
  const subtitle =
    view === "day"
      ? `${Math.abs(dayOffset) <= 1 ? `${DAY_NAMES[day]} ${dayDate(weekStart, day)} · ` : ""}` +
        `${hours(dayLoad ? totalMinutes(dayLoad) : 0)}h planned · ${hours(dayLoad?.done ?? 0)}h done`
      : view === "month"
      ? "Tap a day to open it · swipe for other months"
      : view === "year"
        ? "Tap a month to open it · swipe for other years"
        : // The dates go here only when the title is "This/Next/Last week"; otherwise the title is the dates.
          `${Math.abs(weekOffset) <= 1 ? `${weekRange(weekStart)} · ` : ""}` +
          `${hours(plannedMin)}h planned · ${hours(doneMin)}h done · ${hours(capacity.freeMinutes)}h free`;

  /** What one swipe moves by, for the hint behind the page. */
  const unit = view === "day" ? "day" : view === "month" ? "month" : view === "year" ? "year" : "week";
  /** One week, month or year back or forward (swiping left or right). */
  const step = (n: number) => {
    if (view === "day") {
      const next = stepDay(weekStart, day, n);
      setWeekStart(next.weekStart);
      setDay(next.day);
    } else if (view === "month") setMonth(addMonths(month, n));
    else if (view === "year") setYear(year + n);
    else setWeekStart(addWeeks(weekStart, n));
  };
  stepRef.current = step;
  const goToToday = () => {
    setWeekStart(thisWeek);
    setDay(todayIndex);
    setMonth(currentMonth);
    setYear(now.getFullYear());
  };
  /** Opens one day in Day view. */
  const openDay = (weekOf: string, d: number) => {
    setWeekStart(weekOf);
    setDay(d);
    setView("day");
  };
  /** Month and Year open on the month/year of the week you were looking at. */
  const switchView = (v: ViewMode) => {
    if (v === "month") setMonth(monthOfWeek(weekStart));
    if (v === "year") setYear(monthOfWeek(weekStart).year);
    setView(v);
  };

  const queueFooter =
    queuedForNextWeek.length > 0 ? (
      <View style={styles.queue}>
        <Text style={styles.queueTitle}>Queued for next week</Text>
        <Text style={styles.queueText}>{queuedForNextWeek.map((q) => q.title).join(", ")}</Text>
      </View>
    ) : undefined;

  return (
    <SafeAreaView ref={screenRef} style={[styles.screen, keyboardLift > 0 && { paddingBottom: keyboardLift }]} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.toggle}>
          {(Object.keys(VIEW_LABELS) as ViewMode[]).map((v) => (
            <Pressable
              key={v}
              onPress={() => switchView(v)}
              style={[styles.toggleItem, view === v && styles.toggleOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: view === v }}
            >
              <Text style={[styles.toggleText, view === v && styles.toggleTextOn]}>{VIEW_LABELS[v]}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.titleRow}>
          <Text style={styles.heading} numberOfLines={1}>
            {title}
          </Text>
          <View style={styles.titleButtons}>
            <Pressable
              onPress={() => setRewardsOpen(true)}
              style={[styles.todayButton, styles.pointsButton]}
              accessibilityRole="button"
              accessibilityLabel={`${points.summary.balance} points. Open rewards`}
            >
              <Ionicons name="star" size={13} color={colors.accentStrong} />
              <Text style={styles.pointsText}>{points.summary.balance}</Text>
            </Pressable>
            {!isCurrent && (
              <Pressable onPress={goToToday} style={styles.todayButton} accessibilityRole="button">
                <Text style={styles.todayButtonText}>Today</Text>
              </Pressable>
            )}
            {view === "day" && (
              <Pressable onPress={() => setView("calendar")} style={styles.todayButton} accessibilityRole="button">
                <Text style={styles.todayButtonText}>See week ›</Text>
              </Pressable>
            )}
            {(view === "calendar" || view === "list") && (
              <Pressable onPress={() => setAgentOpen(true)} style={styles.primaryButton} accessibilityRole="button">
                <Text style={styles.primaryButtonText}>Plan</Text>
              </Pressable>
            )}
            {(view === "calendar" || view === "list") && (
              <Pressable onPress={() => setReviewOpen(true)} style={styles.todayButton} accessibilityRole="button">
                <Text style={styles.todayButtonText}>Review</Text>
              </Pressable>
            )}
            {view === "month" && (
              <Pressable onPress={() => setAskOpen(true)} style={[styles.primaryButton, styles.iconButton]} accessibilityRole="button">
                <Ionicons name="sparkles-outline" size={13} color={colors.white} />
                <Text style={styles.primaryButtonText}>Ask</Text>
              </Pressable>
            )}
            {(view === "month" || view === "year") && (
              <Pressable onPress={() => setTrackedOpen(true)} style={styles.todayButton} accessibilityRole="button">
                <Text style={styles.todayButtonText}>Goals</Text>
              </Pressable>
            )}
            {view === "month" && (
              <Pressable onPress={() => setSummaryOpen(true)} style={styles.todayButton} accessibilityRole="button">
                <Text style={styles.todayButtonText}>Summary</Text>
              </Pressable>
            )}
            {view === "year" && (
              <Pressable onPress={() => setHistoryOpen(true)} style={styles.todayButton} accessibilityRole="button">
                <Text style={styles.todayButtonText}>Past weeks</Text>
              </Pressable>
            )}
            {view === "year" && (
              <Pressable onPress={() => setBackupOpen(true)} style={styles.todayButton} accessibilityRole="button">
                <Text style={styles.todayButtonText}>Backup</Text>
              </Pressable>
            )}
          </View>
        </View>
        <Text style={styles.sub}>{subtitle}</Text>
        {isWeekView && (
          <Pressable onPress={() => setPanelOpen(true)} style={styles.panelButton} accessibilityRole="button">
            <Text style={styles.panelButtonText}>
              {weeklyItems.length === 0
                ? "+ To-dos & goals for this week"
                : `This week: ${weekSummary(weeklyItems).done}/${weeklyItems.length} to-dos & goals done ›`}
              {later.length > 0 ? ` · ${laterHeading(later.length)}` : ""}
            </Text>
          </Pressable>
        )}
        {/* Sunday: a nudge to look back at the week before planning the next. */}
        {isWeekView && weekOffset === 0 && todayIndex === 6 && (
          <Pressable onPress={() => setReviewOpen(true)} style={styles.reviewNudge} accessibilityRole="button">
            <Text style={styles.reviewNudgeText}>It's Sunday: review and plan your week ›</Text>
          </Pressable>
        )}
        {/* A past week can't get new sessions, so "doesn't fit" would only nag. */}
        {isWeekView && weekOffset >= 0 && unplacedSessions > 0 && (
          <Text style={styles.warn}>
            {unplacedSessions} {unplacedSessions === 1 ? "session doesn't" : "sessions don't"} fit this week
          </Text>
        )}
        {saveError && <Text style={styles.warn}>{saveError}</Text>}
      </View>
      {/* Swipe left or right anywhere here: next or previous week (month, year). */}
      <View style={styles.content} {...swipe.panHandlers}>
        {/* Behind the page: says where letting go will take you. */}
        <SwipeHint side="right" text={`Next ${unit} ›`} slide={slide} />
        <SwipeHint side="left" text={`‹ Previous ${unit}`} slide={slide} />
        <Animated.View style={[styles.page, { transform: [{ translateX: slide }] }]}>
        {view === "month" ? (
          <MonthView
            db={db}
            month={month}
            todayKey={dateKey(now)}
            onPressDay={openDay}
          />
        ) : view === "year" ? (
          <YearView
            db={db}
            year={year}
            todayKey={dateKey(now)}
            onPressMonth={(m) => {
              setMonth({ year, month: m });
              setView("month");
            }}
          />
        ) : view === "calendar" || view === "day" ? (
          <>
            {view === "day" && (
              // The week at a glance: tap a day to show it.
              <View style={styles.strip}>
                {DAY_NAMES.map((name, d) => {
                  const on = d === day;
                  const isToday = today?.day === d;
                  return (
                    <Pressable
                      key={d}
                      onPress={() => setDay(d)}
                      style={[styles.stripDay, on && styles.stripOn]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={[styles.stripName, on && styles.stripTextOn]}>{name.slice(0, 2)}</Text>
                      <Text style={[styles.stripDate, isToday && styles.stripToday, on && styles.stripTextOn]}>
                        {dayDate(weekStart, d).split(".")[0]}
                      </Text>
                      <WeatherTag w={weatherFor(d)} color={on ? colors.white : undefined} />
                    </Pressable>
                  );
                })}
              </View>
            )}
            {view === "day" && (
              <HabitsRow
                habits={habits.habits}
                checks={habits.checks}
                day={dayKey(weekStart, day)}
                isFuture={dayKey(weekStart, day) > dateKey(now)}
                onToggle={(id) => habits.toggle(id, dayKey(weekStart, day)).catch(console.error)}
                onOpen={() => setHabitsOpen(true)}
              />
            )}
            {view === "day" && (
              <Pressable onPress={() => setTrackedOpen(true)} style={styles.goalsLine} accessibilityRole="button">
                <Text style={styles.panelButtonText} numberOfLines={2}>
                  {goalsLine ? `Goals this week: ${goalsLine} ›` : "Goals ›"}
                </Text>
              </Pressable>
            )}
            {view === "day" && (
              <DayTodos
                key={`${weekStart}-${day}`} // a fresh card (closed list, empty field) per day
                dayName={dayName}
                items={dayTodos}
                onAdd={(title) => addWeekItem("todo", title, 1, day)}
                onChange={changeWeekItem}
                onDelete={removeWeekItem}
              />
            )}
            <WeekGrid
              key={view} // switching Day ↔ Calendar starts fresh, scrolled to now
              visibleDays={view === "day" ? [day] : undefined}
              onPressDay={(d) => openDay(weekStart, d)}
              weatherFor={weatherFor}
              days={days}
              weekStart={weekStart}
              sleep={sleep}
              windDownMin={windDownMin}
              onPressSleep={(day, field) => setSleepTarget({ day, field })}
              onPressRow={setTapped}
              onHoldSlot={(day, minute) => {
                // Already adding something? Move it here and keep what was typed.
                const slot = formForSlot(day, minute);
                setAdding((f) =>
                  f
                  ? {
                      ...slot,
                      title: f.title,
                      repeat: f.repeat,
                      kind: f.kind === "routine" ? "routine" : "fixed",
                      routineId: f.routineId,
                      categoryId: f.categoryId,
                    }
                  : slot,
                );
                setSheetSize("half");
              }}
              draft={draft}
              onDraftChange={({ days, start, end }) =>
                setAdding((f) => f && { ...f, days, startTime: clock(start), endTime: clock(end) })
              }
              bottomInset={adding && sheetSize === "half" ? screenHeight / 2 : 0}
              groups={groups}
            badges={badges}
              // Dragging is a clear "put it here", so flexible sessions move even onto a busy time.
              onDropRow={async (row, day, minute) => setSaveError(await move(row, day, minute, true))}
              // Calendar only: drop on the edge strip to move it to the next or previous
              // week (same day and time), then show that week so you see where it went.
              onDropToWeek={
                view === "day"
                  ? undefined
                  : async (row, direction, day, minute) => {
                      const target = addWeeks(weekStart, direction);
                      const error = await move(row, day, minute, true, "week", target);
                      setSaveError(error);
                      if (!error) setWeekStart(target);
                    }
              }
              canDropBack={addWeeks(weekStart, -1) >= thisWeek} // never into a week that's over
              today={today}
              footer={queueFooter}
            />
          </>
        ) : (
          <WeekView days={days} weekStart={weekStart} groups={groups} badges={badges} onPressRow={setTapped} footer={queueFooter} weatherFor={weatherFor} />
        )}
        </Animated.View>
      </View>
      {isWeekView && !adding && (
        <Pressable
          style={styles.fab}
          onPress={() => {
          setAdding(EMPTY_FORM);
          setSheetSize("full");
        }}
          accessibilityRole="button"
          accessibilityLabel="Add to your week"
        >
          <Text style={styles.fabText}>+</Text>
        </Pressable>
      )}
      {/* Sheets are modals that would cover the note: it waits until they close. */}
      <PointsNote
        note={
          reviewOpen || agentOpen || rewardsOpen || journeysOpen || planOpen || historyOpen || goalsOpen || trackedOpen ||
          summaryOpen || backupOpen || habitsOpen || panelOpen || tapped
            ? undefined
            : points.note
        }
        onDone={points.clearNote}
      />
      <RewardsSheet
        visible={rewardsOpen}
        summary={points.summary}
        onAdd={points.addReward}
        onRemove={points.removeReward}
        onSpend={points.spend}
        onUndoSpend={points.undoSpend}
        onClose={() => setRewardsOpen(false)}
      />
      <PlanAgentSheet
        visible={agentOpen}
        buildRequest={(wish) =>
          week ? buildPlanRequest(week, allRows, weekStart, wish, categories.map((c) => c.name)) : undefined
        }
        onAccept={acceptProposal}
        onClose={() => setAgentOpen(false)}
      />
      {review && (
        <ReviewSheet
          visible={reviewOpen}
          weekLabel={weekRange(weekStart)}
          nextWeekStart={addWeeks(weekStart, 1)}
          stats={review}
          routines={{ done: [...badges.values()].filter((b) => b === "✓").length, total: badges.size }}
          items={weekItems}
          movedOn={movedOn}
          later={later}
          onPlanNext={() => switchSheet(() => setReviewOpen(false), () => setPlanOpen(true))}
          onPastWeeks={() => switchSheet(() => setReviewOpen(false), () => setHistoryOpen(true))}
          aiSection={<AiSuggestions state={ai.state} onAsk={ai.ask} onAccept={ai.accept} />}
          habitLines={habitReviewLines(habits.habits, habits.checks, weekStart)}
          pointsLine={points.summary.week > 0 ? `You earned ${points.summary.week} points this week.` : undefined}
          onClose={() => setReviewOpen(false)}
        />
      )}
      <HabitsSheet
        visible={habitsOpen}
        weekStart={weekStart}
        todayKey={dateKey(now)}
        habits={habits.habits}
        checks={habits.checks}
        onToggle={(id, d) => habits.toggle(id, d).catch(console.error)}
        onAdd={habits.add}
        onChange={habits.change}
        onDelete={habits.remove}
        onClose={() => setHabitsOpen(false)}
      />
      <BackupSheet
        visible={backupOpen}
        db={db}
        onImported={() => setTimeout(() => onDataReplaced?.(), 1200)} // let "Your calendar is back" show first
        onClose={() => setBackupOpen(false)}
      />
      <MonthSummarySheet
        visible={summaryOpen}
        title={monthTitle(month)}
        saved={monthSummary.saved}
        status={monthSummary.status}
        error={monthSummary.error}
        canWrite={monthSummary.canWrite}
        onWrite={monthSummary.write}
        onClose={() => setSummaryOpen(false)}
      />
      <AskWeeksSheet
        db={db}
        visible={askOpen}
        thisWeek={thisWeek}
        todayKey={dateKey(now)}
        groups={groups}
        later={later}
        onOpenMonth={(key) => {
          const [y, m] = key.split("-").map(Number);
          setAskOpen(false);
          setMonth({ year: y ?? year, month: (m ?? 1) - 1 });
          setView("month");
        }}
        onClose={() => setAskOpen(false)}
      />
      <HistorySheet
        db={db}
        visible={historyOpen}
        thisWeek={thisWeek}
        todayKey={dateKey(now)}
        groups={groups}
        later={later}
        onClose={() => setHistoryOpen(false)}
      />
      <PlanSheet
        db={db}
        visible={planOpen}
        nextWeekStart={addWeeks(weekStart, 1)}
        thisItems={weekItems}
        later={later}
        groups={groups}
        onChanged={refresh}
        onOpenNextWeek={() => {
          setPlanOpen(false);
          setWeekStart(addWeeks(weekStart, 1));
          setView("calendar");
        }}
        onClose={() => setPlanOpen(false)}
      />
      <WeekPanelSheet
        visible={panelOpen}
        weekLabel={weekRange(weekStart)}
        items={weeklyItems}
        goalTime={goalItems.map(({ item, doneThisWeek }) => ({
          title: goals.find((g) => g.id === item.goalId)?.title ?? item.title,
          done: doneThisWeek,
          total: item.timesPerWeek,
        }))}
        onAdd={addWeekItem}
        onChange={changeWeekItem}
        onDelete={removeWeekItem}
        later={later}
        canAddFromLater={canAddFromLater(earliestStart)}
        onAddFromLater={addFromLater}
        onDeleteLater={removeLater}
        onClose={() => setPanelOpen(false)}
        onOpenGoals={() => switchSheet(() => setPanelOpen(false), () => setTrackedOpen(true))}
        journeys={journeys.map((v) => {
          const step = v.journey.steps[v.state.step]!;
          return { title: v.title, step: stepLabel(step), done: v.doneThisWeek, total: step.timesPerWeek };
        })}
        onOpenJourneys={() => switchSheet(() => setPanelOpen(false), () => setJourneysOpen(true))}
      />
      <JourneySheet
        visible={journeysOpen}
        journeys={journeys}
        freeHours={Math.max(0, awakeMin - plannedMin) / 60}
        canStart={canAddFromLater(earliestStart)}
        startsNextWeek={journeyStartsNextWeek}
        onStart={beginJourney}
        onEasier={easierJourney}
        canCheckin={isCurrent}
        current={week.items
          .filter((i) => i.timesPerWeek > 0)
          .map((i) => ({ title: i.title, hours_per_week: Math.round((i.timesPerWeek * i.durationMin) / 6) / 10 }))}
        queue={journeyQueue}
        onBrainDump={applyBrainDump}
        onStartQueued={startQueued}
        onRemoveQueued={removeQueued}
        onCheckinRequest={journeyCheckinRequest}
        onAcceptCheckin={acceptCheckin}
        onStop={endJourney}
        onClose={() => setJourneysOpen(false)}
      />
      <TrackedGoalsSheet
        visible={trackedOpen}
        todayKey={dateKey(now)}
        list={tracked.list}
        onAdd={tracked.add}
        onChange={tracked.change}
        onDelete={tracked.remove}
        onToggle={tracked.toggle}
        onReorder={tracked.reorder}
        onOpenYearMonth={() => switchSheet(() => setTrackedOpen(false), () => setGoalsOpen(true))}
        onClose={() => setTrackedOpen(false)}
      />
      <GoalsSheet
        visible={goalsOpen}
        periods={periods}
        goals={goals}
        planGoals={planGoals}
        weekGoals={weeklyItems.filter((i) => i.kind === "goal")}
        onAddGoal={addGoal}
        onChangeGoal={changeGoal}
        onDeleteGoal={removeGoal}
        onAddToWeek={(g) => addWeekGoalFor(g)}
        onChangeWeekGoal={changeWeekItem}
        goalItems={goalItems}
        sessions={goalSessions}
        onCheckTime={checkGoalTime}
        onMakeTime={makeTimeFor}
        onStopTime={stopGoalTime}
        onClose={() => setGoalsOpen(false)}
      />
      <QuickAddSheet
        form={adding}
        routines={routines}
        onAddRoutine={addRoutine}
        onEditRoutine={editRoutine}
        onDeleteRoutine={removeRoutine}
        onChange={setAdding}
        categories={categories}
        groupActions={groupActions}
        size={sheetSize}
        onSizeChange={setSheetSize}
        weekStart={weekStart}
        week={week}
        rows={allRows}
        onSave={async (r) => setSaveError(await add(r))}
        onClose={() => setAdding(undefined)}
      />
      <SleepSheet
        target={sleepTarget}
        sleep={sleep}
        weekStart={weekStart}
        onSave={changeSleep}
        onClose={() => setSleepTarget(undefined)}
      />
      <ItemActionsSheet
        row={tapped}
        repeats={!!tapped && data.repeatingEventIds.has(tapped.id)}
        canStop={
          !!tapped &&
          (data.repeatingEventIds.has(tapped.id) || (!!tapped.itemId && data.repeatingItemIds.has(tapped.itemId)))
        }
        rows={allRows}
        categories={categories}
        groupActions={groupActions}
        onSetCategory={setRowCategory}
        routines={routines}
        checks={checks}
        onToggleStep={toggleStep}
        onEditRoutine={editRoutine}
        onDeleteRoutine={removeRoutine}
        onRename={rename}
        onResize={resize}
        onAction={act}
        onMove={move}
        weekStart={weekStart}
        todayKey={dateKey(now)}
        checkMove={(row, day, minute) => moveProblem(week, plan, allRows, row, day, minute)}
        onClose={() => setTapped(undefined)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  header: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.surfaceAlt },
  titleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4, rowGap: 8, marginTop: 10, minHeight: 32 },
  content: { flex: 1, overflow: "hidden" },
  page: { flex: 1, backgroundColor: colors.bg },
  swipeHint: { position: "absolute", top: 0, bottom: 0, width: 140, justifyContent: "center", paddingHorizontal: 16 },
  swipeHintText: { fontSize: 14, fontFamily: font.bold, color: colors.accentStrong },
  reviewNudge: {
    alignSelf: "flex-start",
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
  },
  reviewNudgeText: { fontSize: 13, fontFamily: font.bold, color: colors.accentStrong },
  panelButton: {
    alignSelf: "flex-start",
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentSoft,
  },
  panelButtonText: { fontSize: 13, fontFamily: font.bold, color: colors.accentStrong },
  titleButtons: { marginLeft: "auto", flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 6 },
  strip: {
    flexDirection: "row",
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceAlt,
  },
  stripDay: { flex: 1, alignItems: "center", paddingVertical: 4, borderRadius: 10 },
  stripOn: { backgroundColor: colors.accent },
  stripName: { fontSize: 11, fontFamily: font.bold, color: colors.textMuted },
  stripDate: { fontSize: 15, fontFamily: font.bold, color: colors.text },
  stripToday: { color: colors.now },
  stripTextOn: { color: colors.white },
  // Header buttons: the main action solid, the rest outlined, points a badge.
  primaryButton: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, backgroundColor: colors.accent, borderWidth: 1, borderColor: colors.accent },
  primaryButtonText: { fontSize: 13, fontFamily: font.bold, color: colors.white },
  todayButton: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: colors.borderStrong },
  goalsLine: { paddingHorizontal: 16, paddingVertical: 6 },
  todayButtonText: { fontSize: 13, fontFamily: font.bold, color: colors.text },
  iconButton: { flexDirection: "row", alignItems: "center", gap: 4 },
  pointsButton: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 99, borderColor: colors.accentSoft, backgroundColor: colors.accentSoft },
  pointsText: { fontSize: 13, fontFamily: font.bold, color: colors.accentStrong },
  toggle: { flexDirection: "row", backgroundColor: colors.surfaceAlt, borderRadius: 10, padding: 3 },
  toggleItem: { flex: 1, alignItems: "center", paddingVertical: 6, borderRadius: 8 },
  toggleOn: { backgroundColor: colors.white, boxShadow: shadow.subtle },
  toggleText: { fontSize: 13, fontFamily: font.semibold, color: colors.textMuted },
  toggleTextOn: { color: colors.text },
  heading: { flexShrink: 0, maxWidth: "100%", fontSize: 22, fontFamily: font.display, color: colors.text, paddingHorizontal: 4 },
  sub: { marginTop: 4, color: colors.textMuted },
  warn: { marginTop: 4, color: colors.warnText, fontFamily: font.semibold },
  queue: { padding: 12, borderRadius: 10, backgroundColor: colors.warnSoft, gap: 2 },
  queueTitle: { fontFamily: font.bold, color: colors.warnText },
  queueText: { color: colors.warnText },
  fab: {
    position: "absolute",
    right: 20,
    bottom: 28,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
    boxShadow: shadow.raised,
  },
  fabText: { color: colors.white, fontSize: 32, lineHeight: 34, fontFamily: font.regular },
});

/** "Next week ›" behind the page, fading in as the page is pushed aside. */
function SwipeHint({ side, text, slide }: { side: "left" | "right"; text: string; slide: Animated.Value }) {
  const right = side === "right";
  const opacity = slide.interpolate({
    inputRange: right ? [-90, -20] : [20, 90],
    outputRange: right ? [1, 0] : [0, 1],
    extrapolate: "clamp",
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.swipeHint, right ? { right: 0, alignItems: "flex-end" } : { left: 0 }, { opacity }]}
    >
      <Text style={styles.swipeHintText}>{text}</Text>
    </Animated.View>
  );
}
