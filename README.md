# Jesus Reigns Ministries — Website and Web App

Static, responsive JRM website hosted on Cloudflare Pages. The site uses Supabase for authentication, member community features, prayer requests, event registrations, giving references, and admin tools.

## Main files

- `index.html` — public pages and application shell.
- `admin.html` — administrator dashboard; database access is enforced by Supabase RLS.
- `assets/css/` — site, form, and responsive feature styles.
- `assets/js/` — account, community, Bible, devotion, journal, giving, store, and admin functionality.
- `assets/images/` and `assets/brand/` — ministry photography and brand assets.
- `service-worker.js` and `manifest.webmanifest` — installable PWA and offline shell.
- `android/` — Android WebView wrapper and GitHub Actions build workflow.

## Local preview

Serve the repository root with any static web server, for example:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Deployment

Cloudflare Pages serves the repository root. No build command is required. The production branch is `main`.

## Backend

The frontend uses the Supabase publishable key from `assets/js/config.js`. A publishable key is designed for browser use; it is not an administrative secret. Database Row Level Security and Storage policies must remain enabled and are the actual access boundary.

The backend includes:
- Published daily devotions and public prayer/event submissions.
- Member accounts, profiles, private devotional journals, Bible highlights, and reminders.
- Community posts, reactions, comments, follows, group membership, discipleship assignments, and check-ins.
- Giving-reference submissions with administrator confirmation and private member statements.
- Store orders and administrator review tools.

### Giving statements

Only confirmed giving records are included in a member's statement. A member can view their own confirmed records; administrators can review submissions. A submitted receipt is not proof of a confirmed bank payment. Confirm transfers independently before marking a record confirmed.

### Administrator access

Administrators are users listed in `public.admins`. Create the user in Supabase Authentication, then add their Auth user ID to that table using the Supabase SQL editor. Keep public sign-up settings and administrator membership under regular review.

## Release checks

Before a public release, test sign-up/sign-in, password reset, mobile navigation, media uploads, group permissions, admin moderation, donation confirmation, CSV/PDF statements, offline behavior, and the Android package on real devices. The current Android workflow creates a debug-signed APK for testing only; configure a protected production signing key before distributing production updates.


## Audit and release notes — 26 December 2026

- The project archive `JRM-FINAL-main.zip` is retained in the repository. Its paths were checked for traversal entries before extraction; the archive includes the public site, admin site, Android projects, images, worship audio, and the embedded Bible Stories workbook.
- Frontend static checks passed for JavaScript syntax, duplicate HTML IDs, local HTML asset references, CSS brace balance, and image decoding.
- Supabase migration `20261226153037_secure_private_community_content_visibility.sql` aligns private/public post visibility across comments, likes, and community-media reads. The migration is applied to the connected production project.
- Android WebView navigation is restricted to the HTTPS JRM Pages origin for in-app browsing, and mixed content is blocked.
- The two archive-related GitHub Actions workflows now validate the outer and nested ZIP packages without overwriting the production website from a stale nested workbook snapshot.
- Android workflows currently create debug/test APKs. Configure a protected release signing key before distributing a Play Store or production APK.
- Supabase still reports leaked-password protection disabled and multiple permissive-policy performance warnings. Enable leaked-password protection in Authentication settings if the project plan supports it; review the policy warnings carefully before consolidation.
- The `member_profile_giving` table has RLS enabled with no policies, so it fails closed. Keep it that way unless a documented feature needs access.
- Static checks do not replace authenticated end-to-end testing on real Android devices. Verify sign-in, profile edits, public/private posts, group membership, media access, chat attachments/15-day cleanup, admin moderation, giving statements, and worship playback before public release.
