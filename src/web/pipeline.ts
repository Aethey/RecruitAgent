// Pure rules about applications and their interviews.
import { CLOSED_REASONS, STAGES, type Application, type Interview, type Practice, type Stage } from "../shared/model.ts";
import { daysFrom, hasTime, toDate } from "./dates.ts";

export const ACTIVE_STAGES = ["offer", "interviewing", "applied", "interested"] as const;

/** A time-less interview counts as past only once its day is over. */
export function isPast(interview: Interview, now: Date): boolean {
  const start = toDate(interview.at);
  if (!start) return false;
  return hasTime(interview.at) ? start.getTime() + interview.minutes * 60_000 <= now.getTime() : daysFrom(now, start) < 0;
}
export const isUpcoming = (interview: Interview, now: Date) => interview.status === "planned" && !isPast(interview, now);
export const needsDebrief = (interview: Interview, now: Date) =>
  interview.status !== "cancelled" && !interview.debrief && (interview.status === "done" || isPast(interview, now));

/** The next planned interview: dated ones first, in order. */
export function nextInterview(application: Application, now: Date): Interview | undefined {
  return application.interviews
    .filter((interview) => isUpcoming(interview, now))
    .sort((a, b) => (a.at || "9999").localeCompare(b.at || "9999"))[0];
}
export const isPractised = (interview: Interview, practices: Practice[]) =>
  practices.some((practice) => practice.interviewId === interview.id && practice.turns.some((turn) => turn.answer));

/** Soonest date that matters for the row; used for ordering. */
function soonest(application: Application, now: Date): string {
  const dates = [nextInterview(application, now)?.at, application.nextAction.text ? application.nextAction.due : ""].filter(Boolean) as string[];
  return dates.sort()[0] ?? "9999";
}
export const bySoonest = (now: Date) => (a: Application, b: Application) =>
  soonest(a, now).localeCompare(soonest(b, now)) || b.updatedAt.localeCompare(a.updatedAt);

/** Counts only. Casual meetings do not prove that the documents passed. */
export function funnel(applications: Application[]) {
  const offered = (a: Application) => a.stage === "offer" || a.closedReason === "accepted";
  const passed = (a: Application) => offered(a) || a.stage === "interviewing" || a.interviews.some((i) => i.kind !== "casual");
  const applied = (a: Application) => passed(a) || a.stage === "applied" || Boolean(a.appliedOn) || a.closedReason === "rejected";
  return {
    applied: applications.filter(applied).length,
    passed: applications.filter(passed).length,
    offered: applications.filter(offered).length,
  };
}

/** Values of the stage menu: an open stage, or "closed:<reason>". */
export const STAGE_OPTIONS = [
  ...(Object.keys(STAGES) as Stage[]).filter((stage) => stage !== "closed").map((stage) => ({ value: stage as string, label: STAGES[stage] as string })),
  ...Object.entries(CLOSED_REASONS).map(([reason, label]) => ({ value: `closed:${reason}`, label: `${STAGES.closed}（${label}）` })),
];
export const stageValue = (a: Pick<Application, "stage" | "closedReason">) => a.stage === "closed" ? `closed:${a.closedReason ?? "skipped"}` : a.stage;
export const stageLabel = (a: Pick<Application, "stage" | "closedReason">) =>
  a.stage === "closed" && a.closedReason ? CLOSED_REASONS[a.closedReason] : STAGES[a.stage];
export function parseStage(value: string): { stage: Stage; closedReason?: NonNullable<Application["closedReason"]> } {
  const [stage, reason] = value.split(":");
  return reason ? { stage: stage as Stage, closedReason: reason as NonNullable<Application["closedReason"]> } : { stage: stage as Stage };
}
