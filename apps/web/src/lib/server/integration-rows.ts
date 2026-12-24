import type { IntegrationView } from "@assay/connectors";
import type { IntegrationRow } from "../../components/integrations/types";
import { stackLinkFor } from "./aws";

/** What the browser gets about one AWS account: never the role we assume. */
export const awsRow = (i: IntegrationView): IntegrationRow => ({
  id: i.id,
  kind: i.kind,
  accountId: i.accountId,
  status: i.status,
  externalId: i.externalId,
  verifiedAt: i.verifiedAt,
  lastError: i.lastError ?? null,
  stackLink: stackLinkFor(i),
});
