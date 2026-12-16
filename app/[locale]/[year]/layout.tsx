// Every page of one edition (/[locale]/[year]/...) shares this layout: the edition is loaded
// once, from the API, and its navigation bar is shown above the page.
//
// The year is read in the browser (EditionProvider uses useParams), so this layout and the pages
// below need no server-side data: Next.js serves them as a fast static shell, and the results
// arrive from the API right after. <Suspense> is what allows that: the year is not known when
// the shell is built, so Next.js shows the fallback there and fills in the rest in the browser.

import { Suspense } from "react";
import EditionProvider from "@/components/edition/EditionProvider";
import Loading from "@/components/Loading";

export default function EditionLayout({ children }: LayoutProps<"/[locale]/[year]">) {
  return (
    <Suspense fallback={<Loading />}>
      <EditionProvider>{children}</EditionProvider>
    </Suspense>
  );
}
