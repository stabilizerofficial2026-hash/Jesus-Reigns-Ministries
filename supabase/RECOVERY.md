# Supabase database recovery and migration inventory

Project ref: `tupxgwtdpwwgchskhrrx`
Inventory checked: 2026-12-25
Repository: `stabilizerofficial2026-hash/Jesus-Reigns-Ministries`

## Important status

The live Supabase migration history contains **41** recorded versions. This repository currently contains **3** SQL migration files:

- `20261224175502_harden_private_giving_statement_access.sql`
- `20261224180311_harden_community_post_validation_and_ownership.sql`
- `20261226153037_secure_private_community_content_visibility.sql`

The three files above are the only migration SQL currently tracked here. The 38 earlier migration definitions have not been recovered into this repository. The inventory below records their names and versions only; it is **not executable SQL** and must not be treated as a replacement for the missing migration files.

Do not reset the production database, delete migration-history rows, or replay reconstructed/guessed SQL to make the counts match. The live database contains active application data and policies.

## Recorded production migration history

| Version | Name |
|---|---|
| 20261223135053 | initial_jrm_schema |
| 20261223135107 | restrict_is_admin_execute |
| 20261223140224 | harden_public_access_and_limits |
| 20261223140237 | revoke_anon_write_on_devotions |
| 20261223140251 | tune_rls_policies |
| 20261223220820 | seed_devotions |
| 20261223221506 | is_admin_security_invoker |
| 20261223223021 | members_profiles |
| 20261224001212 | members_select_policy_consolidated |
| 20261224033334 | member_messages |
| 20261224040816 | messages_user_id_index |
| 20261224050127 | add_facilitator_live_chat |
| 20261224051316 | add_donation_submission_flow |
| 20261224051334 | allow_admin_donation_review |
| 20261224053829 | enable_donation_submission_realtime |
| 20261224060642 | member_devotional_journal_bible_highlights_and_reminders |
| 20261224060910 | restrict_member_journal_tables_to_authenticated |
| 20261224063712 | add_giving_purpose_to_donation_submissions |
| 20261224071615 | add_giving_outreach_destination |
| 20261224075112 | create_jrm_store_orders |
| 20261224075328 | harden_jrm_store_order_access_and_catalog |
| 20261224075408 | enable_realtime_for_jrm_store_orders |
| 20261224084815 | expand_jrm_store_catalog |
| 20261224085654 | add_jrm_40th_anniversary_polo_store_product |
| 20261224123337 | jrm_discipleship_profiles_and_community |
| 20261224123833 | enable_realtime_for_jrm_community |
| 20261224143517 | jrm_social_feed_assignments |
| 20261224143642 | jrm_social_feed_security_followup |
| 20261224143849 | consolidate_jrm_post_update_policy |
| 20261224144050 | allow_invited_members_to_accept_directly |
| 20261224144141 | harden_jrm_post_quota_and_soft_delete |
| 20261224144228 | enforce_jrm_guidelines_at_database |
| 20261224151451 | index_foreign_keys_community |
| 20261224152615 | community_group_posts_private |
| 20261224160150 | community_profile_remove_giving_add_bible_reading |
| 20261224164837 | community_social_media_follow_and_devotion_checkins |
| 20261224165040 | enable_realtime_for_jrm_social_and_checkins |
| 20261224170858 | private_member_giving_statements |
| 20261224175502 | harden_private_giving_statement_access |
| 20261224180311 | harden_community_post_validation_and_ownership |
| 20261226153037 | secure_private_community_content_visibility |

## Safe recovery procedure

1. Preserve the current production project and take a verified backup before any schema reconciliation.
2. From a trusted workstation with the Supabase CLI, Docker, and the database connection string, export separate role, schema, and data backups. Follow the official [Supabase Backup and Restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) guide.
3. Keep backup files outside the public web root and do not commit database passwords, connection strings, API keys, or production data to Git.
4. Link a local checkout to this project and use the current documented `supabase db pull --remote` workflow to capture the live schema differences into migration files. Review every generated SQL statement before committing; do not blindly run a generated migration against production.
5. Compare the recovered schema and policies with this recorded migration history. Preserve existing migration versions and avoid duplicate version entries.
6. Test restore and migration replay against a separate non-production database before considering any production change.

Useful official references:
- [Supabase CLI: pull schema from a database](https://supabase.com/docs/reference/cli/supabase-db-pull)
- [Supabase backup and restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)

## Current known security follow-up

The Supabase security checks reported that leaked-password protection is disabled. Review and enable this in Supabase Auth password/security settings after confirming the desired authentication policy. This is a dashboard Auth setting, not a SQL migration.
