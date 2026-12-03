// What the header and the account menu offer (FR-34). Staff accounts (@hivaprod.com, since
// 2026-12-03) are for the admin dashboard only: the API refuses them event creation, tickets,
// host applications and team invites (staff.admin_only), so their header shows only Admin and
// Account, not links into flows they can't use (user request 2026-12-03). Pure, so it's tested.

export const MAIN_NAV = [
  { href: "/discover", label: "discover" },
  { href: "/my-tickets", label: "myTickets" },
  { href: "/host/events/new", label: "hostEvent" },
] as const;

export type MainNavItem = (typeof MAIN_NAV)[number];

/** The header's main links: none for staff. */
export function mainNav(isStaff: boolean): readonly MainNavItem[] {
  return isStaff ? [] : MAIN_NAV;
}

/** Search opens Discover's results, so staff don't get it either. */
export function showSearch(isStaff: boolean): boolean {
  return !isStaff;
}

export type AccountItem = "myTickets" | "account" | "dashboard" | "admin";

/** The account menu's links, in order: staff get Account and Admin only. */
export function accountItems(s: { isStaff: boolean; isHost: boolean }): AccountItem[] {
  if (s.isStaff) return ["account", "admin"];
  return s.isHost ? ["myTickets", "account", "dashboard"] : ["myTickets", "account"];
}
