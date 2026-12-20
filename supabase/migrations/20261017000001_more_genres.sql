-- =============================================================================
-- Music: pick as many genres as you like (was at most 3), still in order of preference.
-- =============================================================================

create or replace function public.validate_music_prefs(p jsonb)
returns jsonb language plpgsql immutable as $$
declare
  n int;
begin
  if p is null then return null; end if;
  if jsonb_typeof(p -> 'genres') <> 'array' then raise exception 'genres must be an array'; end if;
  n := jsonb_array_length(p -> 'genres');
  if n < 1 or n > 30 then raise exception 'Pick between 1 and 30 genres'; end if;
  if p ? 'energy' and ((p ->> 'energy')::numeric not between 1 and 5) then
    raise exception 'energy must be 1-5';
  end if;
  if p ? 'era' and ((p ->> 'era')::numeric not between 0 and 1) then
    raise exception 'era must be 0-1';
  end if;
  if char_length(coalesce(p ->> 'request', '')) > 120 then raise exception 'Song request too long'; end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'genres', p -> 'genres',
    'veto', nullif(lower(trim(p ->> 'veto')), ''),
    'energy', (p ->> 'energy')::numeric,
    'era', (p ->> 'era')::numeric,
    'request', nullif(trim(p ->> 'request'), '')
  ));
end;
$$;

create or replace function public.compute_event_vibe(p_event uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  with g as (
    select eg.user_id as uid, m.prefs as mp,
           (case when eg.status = 'going' then 1.0 else 0.5 end)
           * (1 + 0.5 * eg.plus_ones)
           * (case when eg.user_id = e.host_id then 1.5 else 1.0 end) as w
    from event_guests eg
    join events e on e.id = eg.event_id
    join rsvp_music m on m.event_id = eg.event_id and m.user_id = eg.user_id
    where eg.event_id = p_event
      and eg.status in ('going', 'maybe')
  ),
  tot as (
    select coalesce(sum(w), 0) as total, count(*) as n from g
  ),
  -- Rank weights 1, 0.7, 0.5, then fading by 15% per place. A guest's weights are scaled
  -- down to at most 2.2 in total (what three picks give), so listing ten genres spreads
  -- your vote instead of multiplying it.
  ranked as (
    select g.w, lower(x.genre) as genre,
           case when x.ord <= 3 then (array[1.0, 0.7, 0.5])[x.ord] else 0.5 * power(0.85, x.ord - 3) end as rw,
           g.uid
    from g, jsonb_array_elements_text(g.mp -> 'genres') with ordinality as x(genre, ord)
  ),
  pos as (
    select genre, sum(w * rw / greatest(1.0, per_guest / 2.2)) as s
    from (select r.*, sum(rw) over (partition by uid) as per_guest from ranked r) t
    group by 1
  ),
  neg as (
    select g.mp ->> 'veto' as genre, sum(g.w) as s
    from g where g.mp ? 'veto'
    group by 1
  ),
  scored as (
    select coalesce(pos.genre, neg.genre) as genre,
           (coalesce(pos.s, 0) - 1.5 * coalesce(neg.s, 0)) / nullif(tot.total, 0) as score,
           coalesce(neg.s, 0) as veto_w
    from pos
    full join neg on neg.genre = pos.genre
    cross join tot
  ),
  top_genres as (
    select genre, score, score / sum(score) over () as share
    from (select * from scored where score > 0 order by score desc limit 5) t
  ),
  energy as (
    select (g.mp ->> 'energy')::numeric as e, g.w,
           sum(g.w) over (order by (g.mp ->> 'energy')::numeric rows unbounded preceding) as cum,
           sum(g.w) over () as total
    from g where g.mp ? 'energy'
  )
  select jsonb_build_object(
    'respondents', (select n from tot),
    'ready', (select n from tot) >= 3,
    'genres', coalesce((
      select jsonb_agg(jsonb_build_object('genre', genre, 'pct', round(share * 100)) order by score desc)
      from top_genres
    ), '[]'::jsonb),
    'avoid', coalesce((
      select jsonb_agg(genre order by veto_w desc)
      from (select genre, veto_w from scored where veto_w > 0 order by veto_w desc limit 3) v
    ), '[]'::jsonb),
    'energy', (select e from energy where cum >= total / 2 order by e limit 1),
    'era', (select round(sum(g.w * (g.mp ->> 'era')::numeric) / nullif(sum(g.w), 0), 2)
            from g where g.mp ? 'era'),
    'requests', coalesce((
      select jsonb_agg(g.mp ->> 'request') from g where g.mp ? 'request'
    ), '[]'::jsonb),
    'computed_at', now()
  );
$$;
