create or replace function public.enforce_jrm_daily_post_limit()
returns trigger
language plpgsql
set search_path = public
as $function$
declare
  day_start timestamptz;
  day_end timestamptz;
  post_count integer;
begin
  if new.user_id is distinct from auth.uid() then
    raise exception 'You can only publish as your signed-in account.';
  end if;

  if new.body ~* '(https?://|www[.]|[[:alnum:]_.+-]+@[[:alnum:].-]+[.][a-z]{2,}|porn|pornograph|onlyfans|escort|sex tape|casino|crypto giveaway|investment guaranteed|loan scam|scam|hate speech|political debate|harass|explicit nude)' then
    raise exception 'This post does not meet the JRM Community Guidelines. Please share text-only, Christ-centered content.';
  end if;

  new.created_at := now();
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || (now() at time zone 'Asia/Manila')::date::text, 0));
  day_start := date_trunc('day', now() at time zone 'Asia/Manila') at time zone 'Asia/Manila';
  day_end := day_start + interval '1 day';

  select count(*) into post_count
  from public.community_posts
  where user_id = new.user_id
    and created_at >= day_start
    and created_at < day_end;

  if post_count >= 3 then
    raise exception 'Daily post limit reached. You can publish up to 3 posts per day (Philippines time).';
  end if;

  new.status := 'published';
  return new;
end;
$function$;

create or replace function public.guard_jrm_post_owner_updates()
returns trigger
language plpgsql
set search_path = public
as $function$
begin
  if old.user_id = (select auth.uid()) then
    new.user_id := old.user_id;
    new.created_at := old.created_at;
    new.group_id := old.group_id;
    new.media_path := old.media_path;
    new.media_type := old.media_type;
    new.media_mime := old.media_mime;

    if new.status not in ('published','removed') then
      raise exception 'Members may only edit or remove their own published posts.';
    end if;

    if new.body ~* '(https?://|www[.]|[[:alnum:]_.+-]+@[[:alnum:].-]+[.][a-z]{2,}|porn|pornograph|onlyfans|escort|sex tape|casino|crypto giveaway|investment guaranteed|loan scam|scam|hate speech|political debate|harass|explicit nude)' then
      raise exception 'This post does not meet the JRM Community Guidelines. Please share text-only, Christ-centered content.';
    end if;
  end if;
  return new;
end;
$function$;
