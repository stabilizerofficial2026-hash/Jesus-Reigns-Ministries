-- Keep private community posts private across related content.
-- Comments, likes, and media must follow the parent post's visibility and group rules.

create or replace function public.can_view_community_post(p_post_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select exists (
    select 1
    from public.community_posts as p
    where p.id = p_post_id
      and p.status = 'published'
      and (
        p.user_id = (select auth.uid())
        or (select public.is_admin())
        or (
          p.visibility = 'public'
          and (
            p.group_id is null
            or exists (
              select 1
              from public.discipleship_groups as g
              where g.id = p.group_id
                and (
                  g.leader_id = (select auth.uid())
                  or exists (
                    select 1
                    from public.discipleship_group_members as gm
                    where gm.group_id = g.id
                      and gm.user_id = (select auth.uid())
                      and gm.status = 'approved'
                  )
                )
            )
          )
        )
      )
  );
$function$;

revoke all on function public.can_view_community_post(uuid) from public, anon;
grant execute on function public.can_view_community_post(uuid) to authenticated;

drop policy if exists "members read visible post comments" on public.community_post_comments;
create policy "members read visible post comments"
on public.community_post_comments
for select
to authenticated
using (
  (status = 'published' and public.can_view_community_post(post_id))
  or user_id = (select auth.uid())
  or (select public.is_admin())
);

drop policy if exists "members comment on visible posts" on public.community_post_comments;
create policy "members comment on visible posts"
on public.community_post_comments
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and status = 'published'
  and public.can_view_community_post(post_id)
);

drop policy if exists "likes readable by signed in members" on public.community_post_likes;
create policy "likes readable by signed in members"
on public.community_post_likes
for select
to authenticated
using (public.can_view_community_post(post_id));

drop policy if exists "members like published posts" on public.community_post_likes;
create policy "members like published posts"
on public.community_post_likes
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and public.can_view_community_post(post_id)
);

drop policy if exists "JRM members read media attached to visible posts" on storage.objects;
create policy "JRM members read media attached to visible posts"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'jrm-community-media'
  and exists (
    select 1
    from public.community_posts as p
    where p.media_path = objects.name
      and public.can_view_community_post(p.id)
  )
);
