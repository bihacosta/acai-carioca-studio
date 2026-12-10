// Recurring meetings and fixed marketing tasks: when does each one happen?
export type Frequency = "daily" | "weekly" | "biweekly" | "monthly" | "quarterly";
export type Routine = {
  id: string; kind: "meeting" | "task"; title: string; notes: string | null; frequency: Frequency;
  weekday: number | null; month_day: number | null; month_week: number | null; start_date: string;
  time_of_day: string | null; duration_min: number | null; people: string | null; link: string | null;
  done: string[]; active: boolean; sort_order: number;
};

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const ORDINALS = ["", "first", "second", "third", "fourth", "last"];
export const FREQUENCIES: { key: Frequency; label: string }[] = [
  { key: "daily", label: "Every weekday" },
  { key: "weekly", label: "Weekly" },
  { key: "biweekly", label: "Every 2 weeks" },
  { key: "monthly", label: "Monthly" },
  { key: "quarterly", label: "Every 3 months" }
];

const utc = (iso: string) => new Date(iso + "T00:00:00Z");
export const isoOf = (d: Date) => d.toISOString().slice(0, 10);
export const addDaysIso = (iso: string, n: number) => { const d = utc(iso); d.setUTCDate(d.getUTCDate() + n); return isoOf(d); };
export const mondayOf = (iso: string) => { const d = utc(iso); const back = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - back); return isoOf(d); };
export const todayIso = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`; };
const ordinalDay = (n: number) => n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");

export function occursOn(r: Routine, iso: string): boolean {
  if (!r.active || iso < r.start_date) return false;
  const d = utc(iso); const wd = d.getUTCDay();
  switch (r.frequency) {
    case "daily": return wd >= 1 && wd <= 5;
    case "weekly": return wd === (r.weekday ?? 1);
    case "biweekly": {
      if (wd !== (r.weekday ?? 1)) return false;
      const weeks = Math.round((utc(mondayOf(iso)).getTime() - utc(mondayOf(r.start_date)).getTime()) / (7 * 864e5));
      return weeks % 2 === 0;
    }
    case "monthly":
    case "quarterly": {
      if (r.frequency === "quarterly") {
        const s = utc(r.start_date);
        const months = (d.getUTCFullYear() - s.getUTCFullYear()) * 12 + d.getUTCMonth() - s.getUTCMonth();
        if (months % 3 !== 0) return false;
      }
      const day = d.getUTCDate();
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      if (r.month_week) {
        if (wd !== (r.weekday ?? 1)) return false;
        return r.month_week === 5 ? day + 7 > last : Math.ceil(day / 7) === r.month_week;
      }
      return day === Math.min(r.month_day ?? 1, last);
    }
  }
}

export function nextOccurrence(r: Routine, from: string, horizon = 400): string | null {
  let iso = from < r.start_date ? r.start_date : from;
  for (let i = 0; i < horizon; i++) { if (occursOn(r, iso)) return iso; iso = addDaysIso(iso, 1); }
  return null;
}

export function describe(r: Routine): string {
  const day = WEEKDAYS[r.weekday ?? 1];
  switch (r.frequency) {
    case "daily": return "Every weekday";
    case "weekly": return `Every ${day}`;
    case "biweekly": return `Every other ${day}`;
    case "monthly": return r.month_week ? `The ${ORDINALS[r.month_week]} ${day} of each month` : `The ${ordinalDay(r.month_day ?? 1)} of each month`;
    case "quarterly": return r.month_week ? `Every 3 months, ${ORDINALS[r.month_week]} ${day}` : `Every 3 months, on the ${ordinalDay(r.month_day ?? 1)}`;
  }
}

export const prettyTime = (t: string | null) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  if (!Number.isFinite(h)) return t;
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
export const prettyDuration = (min: number | null) => !min ? "" : min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}min` : ""}`;

// A starting set the team can edit or delete
export const SUGGESTED: Partial<Routine>[] = [
  { kind: "meeting", title: "Weekly marketing meeting", frequency: "weekly", weekday: 1, time_of_day: "10:00", duration_min: 45, notes: "Last week's results, this week's priorities, content for the next 2 weeks." },
  { kind: "meeting", title: "Monthly results review", frequency: "monthly", weekday: 2, month_week: 1, time_of_day: "11:00", duration_min: 60, notes: "Numbers from last month, what worked, plan and budget for next month." },
  { kind: "task", title: "Schedule next week's posts", frequency: "weekly", weekday: 4 },
  { kind: "task", title: "Send content calendar for approval", frequency: "biweekly", weekday: 3 },
  { kind: "task", title: "Reply to comments, DMs and reviews", frequency: "daily" },
  { kind: "task", title: "Monthly metrics report", frequency: "monthly", month_day: 3 },
  { kind: "task", title: "Plan next month's newsletter", frequency: "monthly", month_day: 15 },
  { kind: "task", title: "Quarterly campaign and budget review", frequency: "quarterly", weekday: 1, month_week: 1 }
];
