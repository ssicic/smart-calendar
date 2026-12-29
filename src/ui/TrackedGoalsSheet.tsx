import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { Priority, TrackedGoal } from "../db/trackedStore";
import { Chips } from "./Chips";
import { Backdrop } from "./keyboard";
import { colors, font, radius } from "./theme";
import {
  PRIORITIES,
  countIn,
  monthCounts,
  periodAt,
  progressText,
  targetFor,
  tooMuchNote,
  trackedNameProblem,
  type Period,
  type PeriodKind,
} from "./tracked";
import type { GoalWithDays } from "./useTrackedGoals";
import { dayDate, dayKey, monthShort } from "./weekDate";

interface Props {
  visible: boolean;
  todayKey: string;
  list: GoalWithDays[];
  onAdd: (g: Omit<TrackedGoal, "id" | "startedOn" | "archived">) => Promise<void>;
  onChange: (g: TrackedGoal) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onToggle: (id: string, day: string) => Promise<void>;
  onReorder: (id: string, dir: -1 | 1) => Promise<void>;
  /** Year and month goals live in their own sheet. */
  onOpenYearMonth: () => void;
  onClose: () => void;
}

const KINDS: { value: PeriodKind; label: string }[] = [
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
];
const TIMES = [1, 2, 3, 4, 5, 6, 7].map((t) => ({ value: t, label: t === 7 ? "Every day" : `${t}×` }));
const DAY_LETTERS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

/** The editor's values: a new goal (no id) or one being changed. */
interface Draft {
  id?: string;
  title: string;
  priority: Priority;
  targetPerWeek: number;
  matchText: string;
}
const NEW: Draft = { title: "", priority: "core", targetPerWeek: 2, matchText: "" };

/** Goals to keep up with, by priority, with this week's, month's or year's progress. */
export function TrackedGoalsSheet(props: Props) {
  const { visible, todayKey, list, onClose } = props;
  const [kind, setKind] = useState<PeriodKind>("week");
  const [offset, setOffset] = useState(0);
  const [draft, setDraft] = useState<Draft>();
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string>();
  const [error, setError] = useState<string>();

  const edit = (d: Draft | undefined) => {
    setDraft(d);
    setError(undefined);
    setConfirmDelete(undefined);
  };
  useEffect(() => {
    if (visible) return;
    edit(undefined);
    setOffset(0);
    setArchiveOpen(false);
  }, [visible]);

  const goals = list.map((x) => x.goal);
  const active = list.filter((x) => !x.goal.archived);
  const archived = list.filter((x) => x.goal.archived);
  const period = periodAt(kind, offset, todayKey);
  const note = tooMuchNote(goals);

  const run = (work: Promise<void>) =>
    work.catch((e: unknown) => {
      console.error(e);
      setError("That didn't save. Try again.");
    });

  const save = async () => {
    if (!draft) return;
    const bad = trackedNameProblem(draft.title, goals, draft.id);
    if (bad) return setError(bad);
    const title = draft.title.trim();
    const values = { title, priority: draft.priority, targetPerWeek: draft.targetPerWeek };
    const old = goals.find((g) => g.id === draft.id);
    await run(
      old
        ? props.onChange({ ...old, ...values, matchText: draft.matchText.trim() })
        : props.onAdd({ ...values, matchText: title }), // calendar blocks with its name count from the start
    ).then(() => edit(undefined));
  };

  const remove = (id: string) => {
    if (confirmDelete !== id) return setConfirmDelete(id);
    void run(props.onDelete(id)).then(() => edit(undefined));
  };

  const editor = (d: Draft, x?: GoalWithDays) => (
    <View style={styles.editor}>
      {x && kind === "week" && <DayDots x={x} period={period} todayKey={todayKey} onToggle={(day) => run(props.onToggle(x.goal.id, day))} />}
      <Text style={styles.label}>{x ? "Name" : "New goal"}</Text>
      <TextInput
        style={styles.input}
        value={d.title}
        onChangeText={(title) => setDraft({ ...d, title })}
        placeholder="Spanish, Workout, Reading…"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Goal name"
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <Text style={styles.label}>Priority</Text>
      <Chips options={PRIORITIES} isSelected={(p) => p === d.priority} onPress={(priority) => setDraft({ ...d, priority })} />
      <Text style={styles.muted}>{PRIORITIES.find((p) => p.value === d.priority)?.hint}</Text>
      {d.priority !== "log" && (
        <>
          <Text style={styles.label}>Days a week</Text>
          <Chips options={TIMES} isSelected={(t) => t === d.targetPerWeek} onPress={(targetPerWeek) => setDraft({ ...d, targetPerWeek })} />
        </>
      )}
      {x && (
        <>
          <Text style={styles.label}>Counts done calendar blocks named</Text>
          <TextInput
            style={styles.input}
            value={d.matchText}
            onChangeText={(matchText) => setDraft({ ...d, matchText })}
            placeholder="Nothing from the calendar"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Counts done calendar blocks named"
          />
        </>
      )}
      {error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.buttons}>
        <Pressable onPress={() => edit(undefined)} style={styles.secondary} accessibilityRole="button">
          <Text style={styles.secondaryText}>Cancel</Text>
        </Pressable>
        <Pressable onPress={save} style={styles.primary} accessibilityRole="button">
          <Text style={styles.primaryText}>{x ? "Save" : "Add goal"}</Text>
        </Pressable>
      </View>
      {x && (
        <View style={styles.quietRow}>
          <Quiet icon="arrow-up" label="Up" onPress={() => run(props.onReorder(x.goal.id, -1))} />
          <Quiet icon="arrow-down" label="Down" onPress={() => run(props.onReorder(x.goal.id, 1))} />
          <Quiet
            icon="archive-outline"
            label="Archive"
            onPress={() => void run(props.onChange({ ...x.goal, archived: true })).then(() => edit(undefined))}
          />
          <Quiet
            icon="trash-outline"
            label={confirmDelete === x.goal.id ? "Tap again: deletes its days too" : "Delete"}
            danger
            onPress={() => remove(x.goal.id)}
          />
        </View>
      )}
    </View>
  );

  const row = (x: GoalWithDays) => {
    const { goal, days } = x;
    const open = draft?.id === goal.id;
    const count = countIn(days, period);
    const target = targetFor(goal, kind, period);
    const doneToday = days.has(todayKey);
    const calendarToday = x.fromCalendar.has(todayKey);
    return (
      <View key={goal.id} style={styles.goal}>
        <View style={styles.goalTop}>
          <Pressable
            style={styles.flex}
            onPress={() => (open ? edit(undefined) : edit({ ...goal }))}
            accessibilityRole="button"
            accessibilityLabel={`${goal.title}, ${progressText(count, target)}. Edit`}
            accessibilityState={{ expanded: open }}
          >
            <View style={styles.goalNames}>
              <Text style={styles.goalTitle} numberOfLines={1}>
                {goal.title}
              </Text>
              <Text style={[styles.count, target !== undefined && count >= target && styles.countGood]}>
                {progressText(count, target)}
              </Text>
            </View>
            {target !== undefined && (
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${Math.min(100, Math.round((count / target) * 100))}%` }]} />
              </View>
            )}
            {kind === "year" && <YearBars counts={monthCounts(days, period.label)} />}
          </Pressable>
          {offset === 0 && (
            <Pressable
              onPress={() => run(props.onToggle(goal.id, todayKey))}
              disabled={calendarToday}
              style={[styles.tick, doneToday && styles.tickOn]}
              hitSlop={6}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: doneToday, disabled: calendarToday }}
              accessibilityLabel={calendarToday ? `${goal.title}, done today on the calendar` : `${goal.title}, done today`}
            >
              <Ionicons name={doneToday ? "checkmark" : "add"} size={18} color={doneToday ? colors.white : colors.accentStrong} />
            </Pressable>
          )}
        </View>
        {open && draft && editor(draft, x)}
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Backdrop style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={styles.heading}>Goals</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button">
              <Text style={styles.link}>Close</Text>
            </Pressable>
          </View>
          <View style={styles.toggle}>
            {KINDS.map((k) => (
              <Pressable
                key={k.value}
                onPress={() => {
                  setKind(k.value);
                  setOffset(0);
                }}
                style={[styles.toggleItem, k.value === kind && styles.toggleOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: k.value === kind }}
              >
                <Text style={[styles.toggleText, k.value === kind && styles.toggleTextOn]}>{k.label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.period}>
            <Pressable onPress={() => setOffset(offset - 1)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`Previous ${kind}`}>
              <Ionicons name="chevron-back" size={20} color={colors.accentStrong} />
            </Pressable>
            <Text style={styles.periodText}>{period.label}</Text>
            <Pressable
              onPress={() => setOffset(offset + 1)}
              disabled={offset >= 0}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={`Next ${kind}`}
              accessibilityState={{ disabled: offset >= 0 }}
            >
              <Ionicons name="chevron-forward" size={20} color={offset >= 0 ? colors.textFainter : colors.accentStrong} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {active.length === 0 && !draft && (
              <Text style={styles.muted}>
                Add a few things you want to keep up with. Tap + on a day you did one. Nothing breaks if you miss a day,
                and you can change or archive a goal whenever you like.
              </Text>
            )}
            {PRIORITIES.map((p) => {
              const mine = active.filter((x) => x.goal.priority === p.value);
              if (mine.length === 0) return null;
              return (
                <View key={p.value} style={styles.section}>
                  <Text style={styles.sectionTitle}>{p.label}</Text>
                  {mine.map(row)}
                </View>
              );
            })}
            {note && <Text style={styles.note}>{note}</Text>}

            {draft && !draft.id ? (
              editor(draft)
            ) : (
              <Pressable onPress={() => edit(NEW)} style={styles.add} accessibilityRole="button">
                <Ionicons name="add" size={18} color={colors.accentStrong} />
                <Text style={styles.addText}>New goal</Text>
              </Pressable>
            )}

            {archived.length > 0 && (
              <Pressable
                onPress={() => setArchiveOpen(!archiveOpen)}
                accessibilityRole="button"
                accessibilityState={{ expanded: archiveOpen }}
              >
                <Text style={styles.link}>
                  Archive ({archived.length}) {archiveOpen ? "▴" : "▾"}
                </Text>
              </Pressable>
            )}
            {archiveOpen &&
              archived.map(({ goal, days }) => (
                <View key={goal.id} style={[styles.goal, styles.archivedRow]}>
                  <View style={styles.flex}>
                    <Text style={styles.goalTitle}>{goal.title}</Text>
                    <Text style={styles.muted}>{progressText(days.size, undefined)} in total</Text>
                  </View>
                  <Quiet icon="arrow-undo-outline" label="Bring back" onPress={() => run(props.onChange({ ...goal, archived: false }))} />
                  <Quiet
                    icon="trash-outline"
                    label={confirmDelete === goal.id ? "Tap again" : "Delete"}
                    danger
                    onPress={() => remove(goal.id)}
                  />
                </View>
              ))}
            {error && !draft && <Text style={styles.error}>{error}</Text>}
            <Pressable onPress={props.onOpenYearMonth} accessibilityRole="button">
              <Text style={styles.link}>Year & month goals ›</Text>
            </Pressable>
          </ScrollView>
        </Pressable>
      </Backdrop>
    </Modal>
  );
}

/** The week's seven days: tap one to log it or take it back. Calendar days are filled already. */
function DayDots(props: { x: GoalWithDays; period: Period; todayKey: string; onToggle: (day: string) => void }) {
  const { x, period, todayKey } = props;
  return (
    <View style={styles.days}>
      {DAY_LETTERS.map((letter, d) => {
        const day = dayKey(period.from, d);
        const on = x.days.has(day);
        const locked = day > todayKey || x.fromCalendar.has(day);
        return (
          <Pressable
            key={day}
            onPress={() => props.onToggle(day)}
            disabled={locked}
            style={styles.dayCell}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on, disabled: locked }}
            accessibilityLabel={`${letter} ${dayDate(period.from, d)}`}
          >
            <Text style={[styles.dayLetter, day === todayKey && styles.today]}>{letter}</Text>
            <View style={[styles.dot, on && styles.dotOn, day > todayKey && styles.dotFuture]}>
              {on && <Ionicons name={x.fromCalendar.has(day) ? "calendar-outline" : "checkmark"} size={14} color={colors.white} />}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Twelve small bars, one per month. */
function YearBars({ counts }: { counts: number[] }) {
  const max = Math.max(1, ...counts);
  return (
    <View style={styles.bars}>
      {counts.map((n, m) => (
        <View key={m} style={styles.barCell}>
          <View style={[styles.bar, n > 0 && styles.barOn, { height: n > 0 ? 4 + Math.round((n / max) * 24) : 3 }]} />
          <Text style={styles.barLabel}>{monthShort(m).slice(0, 1)}</Text>
        </View>
      ))}
    </View>
  );
}

function Quiet(props: { icon: keyof typeof Ionicons.glyphMap; label: string; danger?: boolean; onPress: () => void }) {
  const color = props.danger ? colors.danger : colors.textSoft;
  return (
    <Pressable onPress={props.onPress} style={styles.quiet} hitSlop={4} accessibilityRole="button">
      <Ionicons name={props.icon} size={15} color={color} />
      <Text style={[styles.quietText, { color }]}>{props.label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.backdrop },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    padding: 16,
    paddingBottom: 24,
    maxHeight: "92%",
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    gap: 12,
  },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  heading: { fontSize: 20, fontFamily: font.display, color: colors.text },
  link: { fontSize: 15, color: colors.accent, fontFamily: font.semibold },
  toggle: { flexDirection: "row", backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: 3 },
  toggleItem: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 10 },
  toggleOn: { backgroundColor: colors.accent },
  toggleText: { fontSize: 14, fontFamily: font.semibold, color: colors.textSoft },
  toggleTextOn: { color: colors.white },
  period: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 4 },
  periodText: { fontFamily: font.bold, fontSize: 15, color: colors.text },
  body: { gap: 16, paddingBottom: 16 },
  section: { gap: 8 },
  sectionTitle: { fontFamily: font.bold, fontSize: 13, color: colors.textMuted },
  goal: { padding: 12, borderRadius: radius.lg, backgroundColor: colors.panel, gap: 12 },
  archivedRow: { flexDirection: "row", alignItems: "center" },
  goalTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  goalNames: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  goalTitle: { flex: 1, fontFamily: font.bold, fontSize: 15, color: colors.text },
  count: { fontFamily: font.semibold, fontSize: 13, color: colors.textMuted, fontVariant: ["tabular-nums"] },
  countGood: { color: colors.successStrong },
  track: { marginTop: 8, height: 6, borderRadius: 3, backgroundColor: colors.borderStrong, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
  tick: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  tickOn: { backgroundColor: colors.success, borderColor: colors.success },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 4, marginTop: 8 },
  barCell: { flex: 1, alignItems: "center", gap: 2 },
  bar: { width: "100%", borderRadius: 2, backgroundColor: colors.borderStrong },
  barOn: { backgroundColor: colors.accent },
  barLabel: { fontFamily: font.regular, fontSize: 11, color: colors.textMuted },
  days: { flexDirection: "row", justifyContent: "space-between" },
  dayCell: { alignItems: "center", gap: 4, flex: 1 },
  dayLetter: { fontFamily: font.semibold, fontSize: 11, color: colors.textMuted },
  today: { color: colors.accentStrong, fontFamily: font.heavy },
  dot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  dotOn: { backgroundColor: colors.success, borderColor: colors.success },
  dotFuture: { opacity: 0.35 },
  editor: { gap: 10 },
  label: { fontFamily: font.bold, fontSize: 13, color: colors.textMuted },
  muted: { fontFamily: font.regular, fontSize: 14, color: colors.textMuted, lineHeight: 20 },
  note: { fontFamily: font.regular, fontSize: 14, color: colors.textSoft, lineHeight: 20 },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    fontFamily: font.regular,
    color: colors.text,
    backgroundColor: colors.white,
  },
  error: { fontFamily: font.semibold, color: colors.danger },
  buttons: { flexDirection: "row", gap: 8 },
  secondary: { flex: 1, borderRadius: 12, paddingVertical: 12, alignItems: "center", backgroundColor: colors.surfaceAlt },
  secondaryText: { fontFamily: font.bold, fontSize: 15, color: colors.textSoft },
  primary: { flex: 2, borderRadius: 12, paddingVertical: 12, alignItems: "center", backgroundColor: colors.accent },
  primaryText: { fontFamily: font.bold, fontSize: 15, color: colors.white },
  quietRow: { flexDirection: "row", flexWrap: "wrap", gap: 16, rowGap: 8 },
  quiet: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 6 },
  quietText: { fontFamily: font.semibold, fontSize: 14 },
  add: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.borderStrong,
  },
  addText: { fontFamily: font.bold, fontSize: 15, color: colors.accentStrong },
});
