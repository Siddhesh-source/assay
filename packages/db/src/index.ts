// The raw client is @assay/db/client; lint bans it outside packages/db and the Better Auth factory.
export type { Db, DbOrTx, Tx } from "./client";
export { newId } from "./ids";
export * from "./schema";
export { findIntegrationsByRef, type IntegrationMatch } from "./lookup";
export { findOrgBySlug, listOrgIds } from "./orgs";
export { listSweepTargets, type SweepTarget } from "./sweep";
export { AppEvent, EVENT_TYPES, EVENTS_CHANNEL, listenEvents, notifyEvent, type EventType } from "./events";
export { closeTenantPool, withTenant } from "./tenant";
