// Local dates only: "2027-01-15" or "2027-01-15T14:00", exactly as stored.
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
const DAY = 86_400_000;
const two = (n: number) => String(n).padStart(2, "0");

export function toDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value);
  if (!match) return null;
  const [, y, m, d, h, min] = match;
  return new Date(Number(y), Number(m) - 1, Number(d), Number(h ?? 0), Number(min ?? 0));
}
export const hasTime = (value: string) => value.includes("T");
export const localDay = (date: Date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
export const weekday = (date: Date) => WEEKDAYS[date.getDay()]!;
export const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

/** Calendar days from `now` to `date`; negative when past. */
export function daysFrom(now: Date, date: Date): number {
  const midnight = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((midnight(date) - midnight(now)) / DAY);
}
/** 1/15（金）14:00 */
export function formatDate(value: string): string {
  const date = toDate(value);
  if (!date) return "";
  const day = `${date.getMonth() + 1}/${date.getDate()}（${weekday(date)}）`;
  return hasTime(value) ? `${day}${two(date.getHours())}:${two(date.getMinutes())}` : day;
}
/** An ISO timestamp from the server as a short local date. */
export const formatStamp = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : formatDate(localDay(date));
};
export function relativeDay(days: number): string {
  if (days === 0) return "今日";
  if (days === 1) return "明日";
  if (days === -1) return "昨日";
  return days > 0 ? `あと${days}日` : `${-days}日前`;
}
/** 1:05 */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${two(Math.floor(seconds % 60))}`;
/** 1分5秒 */
export function duration(seconds: number): string {
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return minutes === 0 ? `${rest}秒` : rest === 0 ? `${minutes}分` : `${minutes}分${rest}秒`;
}
/** Calm interview pace: about 320 Japanese characters a minute. */
export const speakingSeconds = (text: string) => Math.round(text.replace(/\s/g, "").length / 320 * 60);
