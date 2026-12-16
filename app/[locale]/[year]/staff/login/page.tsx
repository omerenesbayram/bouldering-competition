// /[locale]/[year]/staff/login - staff login.
//
// Loaded in the browser from the API, like the other edition pages (see the edition layout), so
// `instant = false` and a <Suspense> boundary, as there.

import { Suspense } from "react";
import Loading from "@/components/Loading";
import StaffLoginView from "@/components/views/StaffLoginView";

export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <StaffLoginView />
    </Suspense>
  );
}
