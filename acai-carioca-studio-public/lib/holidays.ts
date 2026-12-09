// US holidays shown on the content calendar. Calculated for any year, so nothing
// needs to be saved in the database or updated by hand each year.
// "holiday" = federal holiday; "observance" = popular date for marketing content.

export type Holiday = { date: string; name: string; kind: "holiday" | "observance" };

const iso = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

// nth weekday of a month (weekday: 0=Sun…6=Sat; n=-1 means the last one)
function nthWeekday(y: number, m: number, weekday: number, n: number) {
  if (n > 0) {
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
  }
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lastWd = new Date(Date.UTC(y, m - 1, lastDay)).getUTCDay();
  return lastDay - ((lastWd - weekday + 7) % 7);
}

// Easter Sunday (Gregorian calendar)
function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

const cache = new Map<number, Holiday[]>();

export function usHolidays(year: number): Holiday[] {
  const hit = cache.get(year);
  if (hit) return hit;
  const thanksgiving = nthWeekday(year, 11, 4, 4);
  const blackFriday = new Date(Date.UTC(year, 10, thanksgiving + 1));
  const smallBizSaturday = new Date(Date.UTC(year, 10, thanksgiving + 2));
  const cyberMonday = new Date(Date.UTC(year, 10, thanksgiving + 4));
  const fromDate = (d: Date) => iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  const e = easter(year);
  const list: Holiday[] = [
    { date: iso(year, 1, 1), name: "New Year's Day", kind: "holiday" },
    { date: iso(year, 1, nthWeekday(year, 1, 1, 3)), name: "Martin Luther King Jr. Day", kind: "holiday" },
    { date: iso(year, 2, nthWeekday(year, 2, 0, 2)), name: "Super Bowl Sunday", kind: "observance" },
    { date: iso(year, 2, 14), name: "Valentine's Day", kind: "observance" },
    { date: iso(year, 2, nthWeekday(year, 2, 1, 3)), name: "Presidents' Day", kind: "holiday" },
    { date: iso(year, 3, 17), name: "St. Patrick's Day", kind: "observance" },
    { date: iso(year, e.month, e.day), name: "Easter", kind: "observance" },
    { date: iso(year, 5, 5), name: "Cinco de Mayo", kind: "observance" },
    { date: iso(year, 5, nthWeekday(year, 5, 0, 2)), name: "Mother's Day", kind: "observance" },
    { date: iso(year, 5, nthWeekday(year, 5, 1, -1)), name: "Memorial Day", kind: "holiday" },
    { date: iso(year, 6, nthWeekday(year, 6, 0, 3)), name: "Father's Day", kind: "observance" },
    { date: iso(year, 6, 19), name: "Juneteenth", kind: "holiday" },
    { date: iso(year, 7, 4), name: "Independence Day", kind: "holiday" },
    { date: iso(year, 7, nthWeekday(year, 7, 0, 3)), name: "National Ice Cream Day", kind: "observance" },
    { date: iso(year, 9, nthWeekday(year, 9, 1, 1)), name: "Labor Day", kind: "holiday" },
    { date: iso(year, 10, nthWeekday(year, 10, 1, 2)), name: "Columbus / Indigenous Peoples' Day", kind: "holiday" },
    { date: iso(year, 10, 31), name: "Halloween", kind: "observance" },
    { date: iso(year, 11, 11), name: "Veterans Day", kind: "holiday" },
    { date: iso(year, 11, thanksgiving), name: "Thanksgiving", kind: "holiday" },
    { date: fromDate(blackFriday), name: "Black Friday", kind: "observance" },
    { date: fromDate(smallBizSaturday), name: "Small Business Saturday", kind: "observance" },
    { date: fromDate(cyberMonday), name: "Cyber Monday", kind: "observance" },
    { date: iso(year, 12, 24), name: "Christmas Eve", kind: "observance" },
    { date: iso(year, 12, 25), name: "Christmas Day", kind: "holiday" },
    { date: iso(year, 12, 31), name: "New Year's Eve", kind: "observance" },
  ];
  cache.set(year, list);
  return list;
}

export function holidaysOn(date: string): Holiday[] {
  return usHolidays(Number(date.slice(0, 4))).filter(h => h.date === date);
}

// Extra dates for the Annual Plan only (not shown on every client's calendar).
// Comic-Con moves every year, so only confirmed years are listed here.
const COMIC_CON: Record<number, string> = { 2027: "07-22" };

export type PresetGroup = "us" | "seasons" | "brazil" | "sandiego";
// Start of each season in the US (Pacific time): spring, summer, fall, winter.
// Other years fall back to the usual dates, which can be a day off.
const SEASONS: Record<number, [string, string, string, string]> = {
  2026: ["03-20", "06-21", "09-22", "12-21"],
  2027: ["03-20", "06-21", "09-22", "12-21"],
};
export type PlanPreset = { date: string; name: string; kind: "Holiday" | "Commercial"; group: PresetGroup };

export function planPresets(year: number, groups: PresetGroup[]): PlanPreset[] {
  const out: PlanPreset[] = [];
  if (groups.includes("us"))
    usHolidays(year).forEach(h => out.push({ date: h.date, name: h.name, kind: h.kind === "holiday" ? "Holiday" : "Commercial", group: "us" }));
  if (groups.includes("brazil")) {
    const e = easter(year);
    const carnaval = new Date(Date.UTC(year, e.month - 1, e.day - 47));
    out.push(
      { date: iso(year, carnaval.getUTCMonth() + 1, carnaval.getUTCDate()), name: "Carnaval (Brazil)", kind: "Commercial", group: "brazil" },
      { date: iso(year, 6, 24), name: "Festa Junina (Brazil)", kind: "Commercial", group: "brazil" },
      { date: iso(year, 9, 7), name: "Brazilian Independence Day", kind: "Commercial", group: "brazil" }
    );
  }
  if (groups.includes("seasons")) {
    const [sp, su, fa, wi] = SEASONS[year] || ["03-20", "06-21", "09-22", "12-21"];
    out.push(
      { date: `${year}-${sp}`, name: "First day of spring", kind: "Commercial", group: "seasons" },
      { date: `${year}-${su}`, name: "First day of summer", kind: "Commercial", group: "seasons" },
      { date: `${year}-${fa}`, name: "First day of fall", kind: "Commercial", group: "seasons" },
      { date: `${year}-${wi}`, name: "First day of winter", kind: "Commercial", group: "seasons" }
    );
  }
  if (groups.includes("sandiego")) {
    if (COMIC_CON[year]) out.push({ date: `${year}-${COMIC_CON[year]}`, name: "Comic-Con San Diego", kind: "Commercial", group: "sandiego" });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
