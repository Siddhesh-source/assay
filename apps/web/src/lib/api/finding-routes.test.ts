// @vitest-environment node
import { can, ROLES, type Action } from "@assay/auth";
import { describe, expect, it } from "vitest";
import * as controls from "../../app/api/v1/orgs/[org]/controls/route";
import * as events from "../../app/api/v1/orgs/[org]/events/route";
import * as findingDetail from "../../app/api/v1/orgs/[org]/findings/[id]/route";
import * as findingList from "../../app/api/v1/orgs/[org]/findings/route";
import * as fixRequest from "../../app/api/v1/orgs/[org]/findings/[id]/remediations/route";
import { ROUTE_ACCESS, type RouteAccess } from "./define-route";

const rolesOf = (handler: unknown) => (handler as { [ROUTE_ACCESS]: RouteAccess })[ROUTE_ACCESS];
const allowed = (action: Action) => ROLES.filter((r) => can(r, action));

describe("finding routes follow the permission map", () => {
  it.each([
    ["GET controls", controls.GET, "control:read"],
    ["GET events", events.GET, "finding:read"],
    ["GET findings", findingList.GET, "finding:read"],
    ["GET findings/:id", findingDetail.GET, "finding:read"],
    ["POST findings/:id/remediations", fixRequest.POST, "remediation:create"],
  ] as const)("%s", (_name, handler, action) => {
    expect([...(rolesOf(handler) as readonly string[])].sort()).toEqual(allowed(action).sort());
  });
});
