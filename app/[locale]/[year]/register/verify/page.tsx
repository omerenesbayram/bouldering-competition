// /[locale]/[year]/register/verify - opened from the emailed link; confirms the sign-up and shows the bib.
//
// Loaded in the browser from the API, like the other edition pages (see the edition layout), so
// `instant = false` and a <Suspense> boundary, as there.

import { Suspense } from "react";
import Loading from "@/components/Loading";
import VerifyView from "@/components/views/VerifyView";

export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <VerifyView />
    </Suspense>
  );
}
