import { getTranslations } from "next-intl/server";
import { CalendarView } from "@/components/dashboard/CalendarView";
import { getCalendarData } from "@/lib/waitlist";

/** GÖREV D — /dashboard/calendar: tulevat ajat + automaattinen jonotuslistan täyttö. */
export default async function CalendarPage() {
  const t = await getTranslations("Calendar");
  const { appointments, waitlist, backend } = await getCalendarData();
  return (
    <div>
      <h1 className="dash-page-title">{t("title")}</h1>
      <p className="dash-page-sub">{t("subtitle")}</p>
      <CalendarView initialAppointments={appointments} initialWaitlist={waitlist} backend={backend} />
    </div>
  );
}
