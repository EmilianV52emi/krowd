-- =============================================================================
-- Search people by name or by @username.
--   "@ana"  → usernames only (usernames are unique, so this finds one person fast)
--   "Ana"   → names and usernames, as before
-- An exact username comes first. '_' and '%' are matched literally, not as wildcards.
-- =============================================================================
create or replace function public.search_profiles(q text)
returns setof public.profiles language sql stable security invoker set search_path = public as $$
  with s as (
    select left(trim(q), 1) = '@' as by_handle,
           lower(regexp_replace(trim(q), '^@+', '')) as term
  ), e as (
    select by_handle, term,
           replace(replace(replace(term, '\', '\'), '%', '\%'), '_', '\_') as pat
    from s
  )
  select p.*
  from profiles p, e
  where p.id <> auth.uid()
    and char_length(e.term) >= (case when e.by_handle then 1 else 2 end)
    and (p.username like e.pat || '%' or (not e.by_handle and p.display_name ilike '%' || e.pat || '%'))
  order by (p.username = e.term) desc, (p.username like e.pat || '%') desc, p.display_name
  limit 25;
$$;
