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
