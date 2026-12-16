// /[locale]/[year]/staff/grades - grade overview for route setters.
//
// Loaded in the browser from the API, like the other edition pages (see the edition layout), so
// `instant = false` and a <Suspense> boundary, as there.

import { Suspense } from "react";
import Loading from "@/components/Loading";
import GradeOverviewView from "@/components/views/GradeOverviewView";

export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <GradeOverviewView />
    </Suspense>
  );
}
