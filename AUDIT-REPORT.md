# JRM Final Project Audit
Date: 2026-12-26
Repository: stabilizerofficial2026-hash/Jesus-Reigns-Ministries
Archive: JRM-FINAL-main.zip

## Scope reviewed
- Public website and administrator HTML
- CSS and JavaScript modules
- Local image/audio assets and PWA service-worker shell
- Supabase schema, RLS policies, storage policies, migrations, and security/performance findings
- Android member and administrator WebView wrappers
- GitHub Actions workflows
- Embedded Bible Stories workbook archive

## Static validation results
- Archive entries: 121
- Unsafe ZIP traversal/absolute paths: none found
- JavaScript files checked with Node syntax validation: all passed
- Duplicate HTML IDs: none found in index.html or admin.html
- Local HTML asset references: 66 checked; none missing
- CSS brace balance: all four stylesheets balanced
- Raster images decoded with Pillow: 44 checked; none corrupt

## Changes applied
1. Added and applied `20261226153037_secure_private_community_content_visibility.sql`.
   - Added `public.can_view_community_post(uuid)` as a SECURITY INVOKER helper.
   - Limited comment reads/inserts and like reads/inserts to people allowed to see the parent post.
   - Limited private community-media reads to the parent post's visibility and group membership.
   - Verified anon cannot execute the helper and authenticated members can.
2. Hardened the member Android WebView:
   - Blocked mixed content.
   - Kept in-app navigation on the HTTPS JRM Pages origin only.
   - Routed other links to external Android handlers safely.
3. Replaced the stale profile-review workflow, which expected missing ZIP/patch files and auto-triggered itself, with a manual archive validation workflow.
4. Replaced the stale workbook integration workflow, which expected a missing root-level ZIP and could overwrite production files from an older nested snapshot, with a manual validation-only workflow.
5. Documented findings and release checks in README.md.

## Remaining recommendations
- Supabase Auth leaked-password protection remains disabled. Enable it under Authentication settings if supported by the active plan.
- Supabase reports 21 multiple-permissive-policy performance warnings across discipleship tables. Consolidate only after reviewing role and admin access semantics; do not blindly drop policies.
- `member_profile_giving` has RLS enabled with no policies and is therefore fail-closed. Keep that unless a documented access path is required.
- Android CI currently builds debug/test APKs. Add protected production signing before Play Store or public distribution.
- Run authenticated end-to-end tests on real Android devices for auth, profile edits, privacy, groups, media, chat retention, admin moderation, giving statements, and music playback.

## Test limitation
Static checks were completed. Full browser UI smoke testing was blocked by the execution environment's browser network restriction, so no claim of complete visual/end-to-end verification is made.
