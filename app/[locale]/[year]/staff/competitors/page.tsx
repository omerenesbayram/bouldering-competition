// /[locale]/[year]/staff/competitors - the registration desk: pending sign-ups, confirm, edit, register.
//
// Loaded in the browser from the API, like the other edition pages (see the edition layout), so
// `instant = false` and a <Suspense> boundary, as there.

import { Suspense } from "react";
import Loading from "@/components/Loading";
import StaffCompetitorsView from "@/components/views/StaffCompetitorsView";

export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <StaffCompetitorsView />
    </Suspense>
  );
}
