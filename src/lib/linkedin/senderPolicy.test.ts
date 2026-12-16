import { describe, expect, test } from "bun:test";
import { ruleError, rulesOf } from "@/lib/channels/rules";
import { connectorFromLinkName, connectorLinkName, isOrgAdmin } from "./senderPolicy.server";

const USER = "0b9d2a1e-3c4f-4a5b-8c6d-7e8f9a0b1c2d";

describe("the hosted-auth link name", () => {
  test("round-trips a user id", () => expect(connectorFromLinkName(connectorLinkName(USER))).toBe(USER));
  test("ignores anything else", () => {
    expect(connectorFromLinkName("agentsdr")).toBeNull();
    expect(connectorFromLinkName("agentsdr:u:not-a-uuid")).toBeNull();
    expect(connectorFromLinkName(undefined)).toBeNull();
    expect(connectorFromLinkName("some-account-id")).toBeNull();
  });
});

describe("isOrgAdmin", () => {
  test("owners and admins", () => {
    expect(isOrgAdmin({ roles: ["owner"] })).toBe(true);
    expect(isOrgAdmin({ roles: ["admin"] })).toBe(true);
  });
  test("members", () => expect(isOrgAdmin({ roles: ["member"] })).toBe(false));
});

describe("the members-own-accounts rule", () => {
  const rule = rulesOf("linkedin").find((r) => r.key === "membersOwnAccountsOnly")!;
  test("is an off-by-default toggle", () => {
    expect(rule.kind).toBe("toggle");
    expect(rule.default).toBe(false);
  });
  test("accepts only a boolean", () => {
    expect(ruleError(rule, true)).toBeNull();
    expect(ruleError(rule, false)).toBeNull();
    expect(ruleError(rule, "yes")).not.toBeNull();
  });
});
