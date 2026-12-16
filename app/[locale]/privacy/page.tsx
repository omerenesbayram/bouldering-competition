// /[locale]/privacy - the privacy notice the sign-up form's consent box links to (decision J).

import { setRequestLocale } from "next-intl/server";
import PrivacyView from "@/components/views/PrivacyView";

export default async function PrivacyPage({ params }: PageProps<"/[locale]">) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <PrivacyView />;
}
