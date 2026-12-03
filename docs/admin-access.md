# Admin access

The G-ventZ admin dashboard is for platform staff only. It shows every event, host and order, plus the payment settings.

## Where to sign in

| Environment | Admin dashboard | Sign-in page |
|---|---|---|
| Production | https://gventz.com/admin | https://gventz.com/sign-in?next=%2Fadmin |
| Staging | https://staging.gventz.com/admin | https://staging.gventz.com/sign-in?next=%2Fadmin |

There is no separate admin sign-in page. Staff use the normal sign-in (email code). Opening `/admin` while signed out goes to `/sign-in` and back to `/admin` afterwards (`requireUser("/admin")` in `src/app/(site)/admin/layout.tsx`).

## Who is let in (permitted emails)

The API decides, not the website. Every `/v1/admin/*` route has the API's `PlatformStaffGuard`, and it lets a request through only when all three hold:

1. **The email is on the staff list.** That's the table `public.platform_staff` in the Supabase database, matched by lower-case email. An address can be added before its first sign-in.
2. **That email is confirmed** in Supabase Auth, and the account is active (`public.email_confirmed`).
3. **The session uses two-step sign-in** (`aal2`: a passkey or an authenticator app, confirmed in this session).

| Who opens `/admin` | What they see |
|---|---|
| Not signed in | Sent to `/sign-in?next=/admin` |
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

## Not built yet: an allowed group of emails

The requested "admin sign-in with a group of allowed emails (hivaprod)" doesn't exist in either repository yet. Today, access is per email address, using the list and invitations above. This page should be updated once that work lands. Record:
- where the group is defined;
- who can change it;
- whether it replaces or adds to `platform_staff`.
