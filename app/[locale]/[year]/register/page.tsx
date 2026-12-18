// /[locale]/[year]/register - the public sign-up form, then "check your email".
//
// Loaded in the browser from the API, like the other edition pages (see the edition layout), so
// `instant = false` and a <Suspense> boundary, as there.

import { Suspense } from "react";
import Loading from "@/components/Loading";
import RegisterView from "@/components/views/RegisterView";

export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <RegisterView />
    </Suspense>
  );
}
