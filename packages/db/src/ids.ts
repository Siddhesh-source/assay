import { v7 } from "uuid";

/** UUIDv7: sorts by creation time (TDD "Conventions"). Every primary key uses this. */
export function newId(): string {
  return v7();
}
