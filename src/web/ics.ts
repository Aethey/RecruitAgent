// One calendar event as an .ics file, made in the browser.
import { INTERVIEW_KINDS, type Application, type Interview } from "../shared/model.ts";
import { addDays, hasTime, localDay, toDate } from "./dates.ts";

const escape = (text: string) => text.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
const utc = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, "");

/** RFC 5545: at most 75 octets a line, never splitting a character. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  let out = "", size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 74) { out += "\r\n "; size = 1; }
    out += char; size += bytes;
  }
  return out;
}
export function interviewCalendar(application: Application, interview: Interview, now: Date): string | null {
  const start = toDate(interview.at);
  if (!start) return null;
  const timing = hasTime(interview.at)
    ? [`DTSTART:${utc(start)}`, `DTEND:${utc(new Date(start.getTime() + interview.minutes * 60_000))}`]
    : [`DTSTART;VALUE=DATE:${localDay(start).replaceAll("-", "")}`, `DTEND;VALUE=DATE:${localDay(addDays(start, 1)).replaceAll("-", "")}`];
  const description = [application.role, interview.people && `面接官: ${interview.people}`, application.url].filter(Boolean).join("\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//RecruitAgent//JA", "BEGIN:VEVENT",
    `UID:${interview.id}@recruit-agent.local`, `DTSTAMP:${utc(now)}`, ...timing,
    `SUMMARY:${escape(`${application.company} ${INTERVIEW_KINDS[interview.kind]}`)}`,
    interview.place && `LOCATION:${escape(interview.place)}`,
    description && `DESCRIPTION:${escape(description)}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:面接", "TRIGGER:-PT1H", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].filter((line, index, all) => line || index === all.length - 1).map((line) => fold(String(line))).join("\r\n");
}
export function downloadCalendar(application: Application, interview: Interview): void {
  const text = interviewCalendar(application, interview, new Date());
  if (!text) return;
  const url = URL.createObjectURL(new Blob([text], { type: "text/calendar" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${application.company}_${INTERVIEW_KINDS[interview.kind]}.ics`.replace(/[\\/:*?"<>|]/g, "_");
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
