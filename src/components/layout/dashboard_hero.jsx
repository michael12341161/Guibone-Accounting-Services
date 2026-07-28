import React, { useEffect, useMemo, useState } from "react";
import { CalendarDays, Clock3 } from "lucide-react";
import { getUserFirstName } from "./layout_utils";

export default function DashboardHero({ user }) {
  const [currentDateTime, setCurrentDateTime] = useState(() => new Date());

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const tick = () => setCurrentDateTime(new Date());
    tick();

    const intv = window.setInterval(tick, 1000);
    return () => window.clearInterval(intv);
  }, []);

  const dashboardDateTime = useMemo(() => {
    const date = new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(currentDateTime);
    const time = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
    }).format(currentDateTime).toLowerCase();

    return { date, time };
  }, [currentDateTime]);
  const firstName = useMemo(() => getUserFirstName(user), [user]);
  const heading = firstName ? `Welcome, ${firstName}` : "Welcome";

  return (
    <section className="mb-6 overflow-hidden rounded-2xl border border-slate-200 bg-white px-6 py-7 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:px-9 sm:py-8">
      <div>
        <h1 className="text-4xl font-semibold tracking-tight text-slate-950 dark:text-slate-50 sm:text-5xl">
          {heading}
        </h1>

        <div className="mt-6 flex flex-wrap gap-3">
          <div className="inline-flex items-center gap-3 rounded-full border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
            <CalendarDays className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />
            <span className="font-semibold text-slate-900 dark:text-slate-50">Today</span>
            <span className="text-slate-500 dark:text-slate-300">- {dashboardDateTime.date}</span>
          </div>

          <div className="inline-flex items-center gap-3 rounded-full border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
            <Clock3 className="h-4 w-4 text-sky-600 dark:text-sky-300" />
            <span className="font-semibold text-slate-900 dark:text-slate-50">Time</span>
            <span className="text-slate-500 dark:text-slate-300">- {dashboardDateTime.time}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
