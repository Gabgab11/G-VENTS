import { describe, expect, it } from "vitest";
import { accountItems, MAIN_NAV, mainNav, showSearch } from "./header-nav";

describe("header for staff accounts (admin dashboard only)", () => {
  it("gives staff no main links and no search", () => {
    expect(mainNav(true)).toEqual([]);
    expect(showSearch(true)).toBe(false);
  });

  it("keeps Discover, My tickets and Host an event for everyone else", () => {
    expect(mainNav(false).map((n) => n.href)).toEqual(["/discover", "/my-tickets", "/host/events/new"]);
    expect(mainNav(false)).toBe(MAIN_NAV);
    expect(showSearch(false)).toBe(true);
  });

  it("offers staff only Account and Admin in the account menu, even if they host", () => {
    expect(accountItems({ isStaff: true, isHost: false })).toEqual(["account", "admin"]);
    expect(accountItems({ isStaff: true, isHost: true })).toEqual(["account", "admin"]);
  });

  it("never offers Admin to anyone who isn't staff", () => {
    expect(accountItems({ isStaff: false, isHost: false })).toEqual(["myTickets", "account"]);
    expect(accountItems({ isStaff: false, isHost: true })).toEqual(["myTickets", "account", "dashboard"]);
  });
});
