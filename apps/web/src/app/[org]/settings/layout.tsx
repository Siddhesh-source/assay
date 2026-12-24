import type { ReactNode } from "react";
import { SettingsTabs } from "../../../components/org/settings-tabs";

/** Access is checked by the org layout above and by each page. */
export default async function SettingsLayout({ children, params }: { children: ReactNode; params: Promise<{ org: string }> }) {
  const { org } = await params;
  return (
    <div className="flex flex-col gap-8">
      <SettingsTabs orgSlug={org} />
      {children}
    </div>
  );
}
