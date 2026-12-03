# Admin access

The G-ventZ admin dashboard is for platform staff only. It shows every event, host and order, plus the payment settings.

## Where to sign in

| Environment | Admin dashboard | Sign-in page |
|---|---|---|
| Production | https://gventz.com/admin | https://gventz.com/admin/sign-in |
| Staging | https://staging.gventz.com/admin | https://staging.gventz.com/admin/sign-in |

The admin dashboard has its own sign-in page, `/admin/sign-in` (`src/app/(site)/admin/sign-in/page.tsx`). It looks like the public sign-in, but:
- it offers the email code only, with no Google button and no sign-up link;
- it always returns to the admin area;
- it creates the account on first sign-in, so a newly added staff address can sign in straight away.

Opening any admin page while signed out goes to `/admin/sign-in?next=<that page>` (`signInPath` in `src/lib/redirect.ts`). Idle sign-out on an admin page lands there too. Someone already signed in who opens `/admin/sign-in` goes straight on to the dashboard.

The sign-in page lets anyone in only as far as being signed in. Seeing the dashboard still takes the staff list and two-step sign-in below.

The dashboard pages live in the route group `src/app/(site)/admin/(portal)/`. A route group doesn't change the address, so they're still served under `/admin`. The sign-in page sits outside that group, so the dashboard layout doesn't wrap it.

## Who is let in (permitted emails)

The API decides, not the website. Every `/v1/admin/*` route has the API's `PlatformStaffGuard`, and it lets a request through only when all three hold:

1. **The email is on the staff list.** That's the table `public.platform_staff` in the Supabase database, matched by lower-case email. An address can be added before its first sign-in.
2. **That email is confirmed** in Supabase Auth, and the account is active (`public.email_confirmed`).
3. **The session uses two-step sign-in** (`aal2`: a passkey or an authenticator app, confirmed in this session).

| Who opens `/admin` | What they see |
|---|---|
| Not signed in | Sent to `/admin/sign-in?next=/admin` |
| Signed in, not staff | "Not found" (the admin area isn't revealed) |
| Signed in, with an open staff invitation | Sent to `/admin/invite` to accept it |
| Staff, without two-step sign-in in this session | Sent to `/host/settings/security?next=/admin` to set up or confirm it, then back |
| Staff, with two-step sign-in | The dashboard |

The API caches the staff check for 5 seconds per account, so adding or removing someone takes effect almost immediately.

The email addresses themselves aren't written here, so that personal emails stay out of the repository. To see the current list, use either:

- **The dashboard:** `/admin/settings` (staff section), which also shows open invitations.
- **SQL** (Supabase → SQL editor, for the right project):
  ```sql
  select email, note, added_at from public.platform_staff order by added_at;
  ```

## Adding and removing staff

**Usual way: invite from the dashboard.**
1. A staff member opens `/admin/settings`, enters the email and sends the invitation (`POST /v1/admin/staff/invites`).
2. The invitation lasts **7 days** and belongs to that one address.
3. The new person signs in with exactly that address, opens `/admin/invite` and accepts it.
4. They set up two-step sign-in, then open `/admin`.

**To withdraw an invitation:** use `/admin/settings` (`DELETE /v1/admin/staff/invites/{id}`).

**To remove someone:** use `/admin/settings` (`DELETE /v1/admin/staff/{email}`).
- Nobody can remove themselves (`staff.cannot_remove_self`).
- The last staff member can't be removed (`staff.last_member`).

Every change is audited by the API.

**Alternative: a migration.** Add a row to `public.platform_staff` in a new file under `supabase/migrations/`, for example to set up the first staff member of a new environment. It's applied like any other migration: staging first, then production (see the README).

The two hivaprod staff addresses were added this way, in `20261203000100_platform_staff_hivaprod.sql` (note `hivaprod`). After they sign in and set up two-step sign-in, they invite everyone else from `/admin/settings`.

## Not built: a whole-domain rule

Access is still per email address. There is no rule that lets in every `@hivaprod.com` address. Each person is either:
- added by migration (the first hivaprod staff), or
- invited from `/admin/settings`.

This keeps every admin on a named list that can be audited.
