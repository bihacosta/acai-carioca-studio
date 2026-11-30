// US holidays shown on the content calendar. Calculated for any year, so nothing
// needs to be saved in the database or updated by hand each year.
// Only the official (federal) US holidays.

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

const cache = new Map<number, Holiday[]>();

export function usHolidays(year: number): Holiday[] {
  const hit = cache.get(year);
  if (hit) return hit;
  const thanksgiving = nthWeekday(year, 11, 4, 4);
  const list: Holiday[] = [
    { date: iso(year, 1, 1), name: "New Year's Day", kind: "holiday" },
    { date: iso(year, 1, nthWeekday(year, 1, 1, 3)), name: "Martin Luther King Jr. Day", kind: "holiday" },
    { date: iso(year, 2, nthWeekday(year, 2, 1, 3)), name: "Presidents' Day", kind: "holiday" },
    { date: iso(year, 5, nthWeekday(year, 5, 1, -1)), name: "Memorial Day", kind: "holiday" },
    { date: iso(year, 6, 19), name: "Juneteenth", kind: "holiday" },
    { date: iso(year, 7, 4), name: "Independence Day", kind: "holiday" },
    { date: iso(year, 9, nthWeekday(year, 9, 1, 1)), name: "Labor Day", kind: "holiday" },
    { date: iso(year, 10, nthWeekday(year, 10, 1, 2)), name: "Columbus / Indigenous Peoples' Day", kind: "holiday" },
    { date: iso(year, 11, 11), name: "Veterans Day", kind: "holiday" },
    { date: iso(year, 11, thanksgiving), name: "Thanksgiving", kind: "holiday" },
    { date: iso(year, 12, 25), name: "Christmas Day", kind: "holiday" },
  ];
  cache.set(year, list);
  return list;
}

export function holidaysOn(date: string): Holiday[] {
  return usHolidays(Number(date.slice(0, 4))).filter(h => h.date === date);
}
