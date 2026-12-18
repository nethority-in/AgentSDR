/**
 * Dates a shop should plan its ads around in the next 90 days. Only occasions
 * whose date is fixed by the calendar (or by a weekday rule) are listed:
 * festivals that move each year are left out rather than guessed.
 */
export type Occasion = { name: string; date: string; daysAway: number; startAds: string };

const nthWeekday = (year: number, month: number, weekday: number, nth: number) => {
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  return new Date(Date.UTC(year, month, 1 + offset + (nth - 1) * 7));
};
const fixed = (year: number, month: number, day: number) => new Date(Date.UTC(year, month, day));

type Rule = { name: string; on: (year: number) => Date; only?: "in" };
const RULES: Rule[] = [
  { name: "Republic Day", on: (y) => fixed(y, 0, 26), only: "in" },
  { name: "Valentine's Day", on: (y) => fixed(y, 1, 14) },
  { name: "Women's Day", on: (y) => fixed(y, 2, 8) },
  { name: "Mother's Day", on: (y) => nthWeekday(y, 4, 0, 2) },
  { name: "Father's Day", on: (y) => nthWeekday(y, 5, 0, 3) },
  { name: "Independence Day", on: (y) => fixed(y, 7, 15), only: "in" },
  { name: "Halloween", on: (y) => fixed(y, 9, 31) },
  { name: "Children's Day", on: (y) => fixed(y, 10, 14), only: "in" },
  { name: "Black Friday", on: (y) => new Date(nthWeekday(y, 10, 4, 4).getTime() + 86_400_000) },
  { name: "Cyber Monday", on: (y) => new Date(nthWeekday(y, 10, 4, 4).getTime() + 4 * 86_400_000) },
  { name: "Christmas", on: (y) => fixed(y, 11, 25) },
  { name: "New Year's Eve", on: (y) => fixed(y, 11, 31) },
];

const LEAD_DAYS = 21;
const label = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Occasions in the next `horizonDays`, soonest first, each with the date ads should start (3 weeks before). */
export function upcomingOccasions(today: Date, region: "in" | null, horizonDays = 90): Occasion[] {
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const out: Array<Occasion & { at: number }> = [];
  for (const year of [today.getUTCFullYear(), today.getUTCFullYear() + 1]) {
    for (const rule of RULES) {
      if (rule.only && rule.only !== region) continue;
      const date = rule.on(year);
      const daysAway = Math.round((date.getTime() - start) / 86_400_000);
      if (daysAway < 0 || daysAway > horizonDays) continue;
      const ads = new Date(date.getTime() - LEAD_DAYS * 86_400_000);
      out.push({ name: rule.name, date: label(date), daysAway, startAds: ads.getTime() <= start ? "now" : label(ads), at: date.getTime() });
    }
  }
  return out.sort((a, b) => a.at - b.at).map(({ at: _at, ...rest }) => (void _at, rest));
}
