import { z } from "zod";
import { addDays } from "../../garmin/dates";
import { parseCalendar } from "../../trainerroad/ical";
import { READ_ONLY, date } from "../context";
import { error, jsonResult, safely, text } from "../result";
import type { McpServer } from "@modelcontextprotocol/server";

export interface TrainerRoadContext {
  server: McpServer;
  today: string;
  timeZone: string;
  /** TrainerRoad's private calendar export (iCal) URL; the tool explains how to set it when missing. */
  calendarUrl?: string;
}

/** Planned workouts from TrainerRoad's calendar export feed. */
export function registerTrainerRoadTools({ server, today, timeZone, calendarUrl }: TrainerRoadContext) {
  server.registerTool(
    "trainerroad_get_planned_workouts",
    {
      title: "Get planned TrainerRoad workouts",
      description:
        "Upcoming (or past) workouts planned on the user's TrainerRoad calendar, read from TrainerRoad's calendar export: date, workout name and TrainerRoad's description (usually duration, TSS, IF and the workout's goal). TrainerRoad exports planned workouts as all-day events, so times are usually missing. Completed rides are in Garmin: use garmin_search_activities for those.",
      inputSchema: z.object({
        startDate: date("First day to include. Defaults to today").optional(),
        endDate: date("Last day to include. Defaults to 13 days after startDate").optional(),
      }),
      annotations: { title: "Get planned TrainerRoad workouts", ...READ_ONLY },
    },
    ({ startDate, endDate }) =>
      safely(async () => {
        if (!calendarUrl) {
          return error(
            "The TrainerRoad calendar isn't connected: the TRAINERROAD_CALENDAR_URL secret is not set on the Worker. Copy the calendar export URL from TrainerRoad and run `pnpm wrangler secret put TRAINERROAD_CALENDAR_URL`.",
          );
        }
        const start = startDate ?? today;
        const end = endDate ?? addDays(start, 13);
        if (start > end) return error(`startDate (${start}) is after endDate (${end}).`);

        const url = calendarUrl.replace(/^webcal:/i, "https:");
        const response = await fetch(url, { headers: { accept: "text/calendar" } });
        if (!response.ok) {
          return error(
            `TrainerRoad's calendar feed answered ${response.status}. The export URL may have changed: copy it again from TrainerRoad and update the TRAINERROAD_CALENDAR_URL secret.`,
          );
        }
        const events = parseCalendar(await response.text(), timeZone).filter((e) => e.date >= start && e.date <= end);
        if (events.length === 0) return text(`No TrainerRoad workouts are planned between ${start} and ${end}.`);
        return jsonResult(events.map(({ uid: _uid, ...event }) => event), {
          note: `${events.length} planned TrainerRoad workout(s) between ${start} and ${end}.`,
        });
      }),
  );
}
