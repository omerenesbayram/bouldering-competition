// /[locale]/[year]/climbers - the registered climbers list.
//
// Everything on this page is loaded in the browser from the API (see the edition layout), so
// there is nothing for Next.js to prepare on the server. `instant = false` tells Next.js not to
// check this page for "instant navigation": that check expects server-prepared content, and
// would only warn in development.
//
// <Suspense>: the view reads the address (year, ?category=...), which is only known in the
// browser; Next.js shows the fallback until then.

import { Suspense } from "react";
import Loading from "@/components/Loading";
import ClimbersView from "@/components/views/ClimbersView";

export const instant = false;

export default function Page() {
  return (
    <Suspense fallback={<Loading />}>
      <ClimbersView />
    </Suspense>
  );
}
