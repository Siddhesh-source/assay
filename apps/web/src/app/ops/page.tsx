import type { Metadata } from "next";
import { OpsView } from "../../components/ops/ops-view";
import { readOps } from "../../lib/server/ops";

export const metadata: Metadata = { title: "Ops", robots: { index: false, follow: false } };

/** Internal: queue health and dead-lettered jobs across every org. The layout admits staff only. */
export default async function OpsPage() {
  const { queues, dead } = await readOps();
  return <OpsView queues={queues} dead={dead} />;
}
