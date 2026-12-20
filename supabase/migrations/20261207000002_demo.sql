-- =============================================================================
-- Demo data for presentations.
--
--   npx supabase db query --linked "select public.demo_reset()"
--
-- Deletes every demo account (emails ending in @pypa.example — a reserved domain,
-- so no email ever goes out) with everything they made, then builds a fresh,
-- lived-in Bucharest: 10 people, friends and groups, upcoming parties (private and
-- public, at venues and at home), a "who brings what" list, music, outings,
-- past parties with "I was there" posts and notifications. All dates are relative
-- to the moment you run it, so the demo is always current.
--
-- Sign in as  demo@pypa.example  /  pypa-demo-2026
-- Real accounts are never touched. Not callable from the app (no API grant).
-- =============================================================================

create or replace function public.demo_at(p_days int, p_hour int, p_minute int default 0)
returns timestamptz language sql stable as $$
  select (((now() at time zone 'Europe/Bucharest')::date + p_days) + make_time(p_hour, p_minute, 0))
         at time zone 'Europe/Bucharest';
$$;

-- One confirmed account with a password, its identity and a filled-in profile.
create or replace function public.demo_user(p_email text, p_username text, p_name text, p_bio text, p_genres text[])
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', p_email,
          extensions.crypt('pypa-demo-2026', extensions.gen_salt('bf')), now(),
          '{"provider": "email", "providers": ["email"]}'::jsonb,
          jsonb_build_object('has_password', true, 'lang', 'ro', 'demo', true),
          now() - interval '60 days', now(), '', '', '', '');
  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id::text, v_id,
          jsonb_build_object('sub', v_id::text, 'email', p_email, 'email_verified', true),
          'email', now(), now(), now());
  -- Illustrated avatars (DiceBear "Notionists", CC0) in the Late Set colours.
  insert into profiles (id, username, display_name, avatar_url, bio, home_city, base_music, created_at)
  values (v_id, p_username, p_name,
          'https://api.dicebear.com/9.x/notionists/png?size=256&seed=' || p_username
            || '&backgroundColor=e9a23b,d98f84,8fbf9f,f1e9da',
          p_bio, 'București', jsonb_build_object('genres', to_jsonb(p_genres)), now() - interval '60 days');
  return v_id;
end;
$$;

create or replace function public.demo_friends(a uuid, b uuid, p_status public.friend_status default 'accepted', p_by uuid default null)
returns void language sql security definer set search_path = public as $$
  insert into friendships (user_a, user_b, requested_by, status, created_at)
  values (least(a, b), greatest(a, b), coalesce(p_by, a), p_status, now() - interval '30 days');
$$;

-- Puts people on a guest list; the host is already there (event_add_host).
create or replace function public.demo_guests(p_event uuid, p_status public.rsvp_status, p_users uuid[])
returns void language sql security definer set search_path = public as $$
  insert into event_guests (event_id, user_id, invited_by, status, responded_at)
  select p_event, u, e.host_id, p_status, case when p_status <> 'invited' then now() - interval '1 day' end
  from events e, unnest(p_users) u
  where e.id = p_event;
$$;

create or replace function public.demo_reset()
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  -- Free, openly licensed photos (Wikimedia Commons); their credits live in `venues`.
  img_caru    text := 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a9/Edificio_caru_%27cu_bere%2C_01.JPG/1280px-Edificio_caru_%27cu_bere%2C_01.JPG';
  img_manuc   text := 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/74/RO_B_Manuc_Inn.jpg/1280px-RO_B_Manuc_Inn.jpg';
  img_ateneu  text := 'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0b/Ateneo_Rumano%2C_Bucarest%2C_Ruman%C3%ADa%2C_2016-05-29%2C_DD_73.jpg/1280px-Ateneo_Rumano%2C_Bucarest%2C_Ruman%C3%ADa%2C_2016-05-29%2C_DD_73.jpg';
  img_cismigiu text := 'https://upload.wikimedia.org/wikipedia/commons/8/80/Cismigiu-Garden-Bucharest-3.jpg';
  img_park    text := 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a5/King_Mihai_I_Park.jpg/1280px-King_Mihai_I_Park.jpg';
  img_lipscani text := 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5d/Strada_Lipscani_%281%29.jpg/1280px-Strada_Lipscani_%281%29.jpg';

  alex uuid; ana uuid; mihai uuid; ioana uuid; radu uuid; bianca uuid; andrei uuid; teo uuid; vlad uuid; sara uuid;
  g uuid;
  e_house uuid; e_bday uuid; e_techno uuid; e_picnic uuid; e_karaoke uuid; e_games uuid; e_piano uuid; e_jazz uuid;
  p_halloween uuid; p_vinyl uuid; p_concert uuid;
  c_drinks uuid; c_food uuid; c_ice uuid;
  o_beer uuid;
  saturday timestamptz;
begin
  -- 1. Clean slate: demo accounts cascade to everything they own.
  delete from auth.users where email like '%@pypa.example';
  delete from venues where place_id like 'demo:%';

  -- 2. People
  alex   := demo_user('demo@pypa.example', 'alex_ionescu', 'Alex Ionescu', 'Student la Poli. Organizez seri cu prietenii și caut mereu un loc nou.', array['house', 'indie', 'throwbacks']);
  ana    := demo_user('ana@pypa.example', 'ana_pop', 'Ana Popescu', 'Dansez până se aprinde lumina.', array['pop', 'reggaeton', 'latin']);
  mihai  := demo_user('mihai@pypa.example', 'mihai_d', 'Mihai Dumitru', 'DJ amator, colecționez viniluri.', array['techno', 'house', 'disco']);
  ioana  := demo_user('ioana@pypa.example', 'ioana_stan', 'Ioana Stan', 'Jazz, vin roșu și terase bune.', array['jazz', 'indie', 'funk']);
  radu   := demo_user('radu@pypa.example', 'radu_m', 'Radu Marin', 'Mereu ultimul care pleacă.', array['rock', 'metal', 'throwbacks']);
  bianca := demo_user('bianca@pypa.example', 'bianca_g', 'Bianca Georgescu', 'Board games, karaoke și oameni faini.', array['pop', 'k-pop', 'r&b']);
  andrei := demo_user('andrei@pypa.example', 'andrei_p', 'Andrei Pavel', 'Fac cel mai bun guacamole din sector.', array['hip-hop', 'afrobeats', 'r&b']);
  teo    := demo_user('teo@pypa.example', 'teo_ilie', 'Teodora Ilie', 'Nouă în București, caut gașcă.', array['pop', 'indie']);
  vlad   := demo_user('vlad@pypa.example', 'vlad_c', 'Vlad Constantin', 'Techno de luni până duminică.', array['techno', 'drum & bass']);
  sara   := demo_user('sara@pypa.example', 'sara_m', 'Sara Moldovan', 'Picnicuri, viniluri și apusuri.', array['disco', 'funk', 'jazz']);

  -- 3. Friends: Alex has six; Teodora's request is waiting; Vlad and Sara are strangers (met on Discover).
  perform demo_friends(alex, x) from unnest(array[ana, mihai, ioana, radu, bianca, andrei]) x;
  perform demo_friends(ana, mihai);   perform demo_friends(ana, ioana);  perform demo_friends(mihai, radu);
  perform demo_friends(bianca, andrei); perform demo_friends(ioana, bianca); perform demo_friends(vlad, sara);
  perform demo_friends(teo, alex, 'pending', teo);

  insert into friend_groups (owner_id, name, color) values (alex, 'Facultate', 'amber') returning id into g;
  insert into friend_group_members (group_id, user_id) select g, x from unnest(array[ana, mihai, radu]) x;
  insert into friend_groups (owner_id, name, color) values (alex, 'Liceu', 'rose') returning id into g;
  insert into friend_group_members (group_id, user_id) select g, x from unnest(array[ioana, bianca, andrei]) x;

  -- 4. Venues in PYPA's own photo library
  insert into venues (place_id, name, photo_url, photo_source, photo_credit) values
    ('demo:caru-cu-bere', 'Caru'' cu Bere', img_caru, 'wikimedia', 'sailko · Wikimedia Commons · CC BY-SA 3.0'),
    ('demo:hanul-lui-manuc', 'Hanul lui Manuc', img_manuc, 'wikimedia', 'Andrei Stroe · Wikimedia Commons · CC BY-SA 3.0 ro'),
    ('demo:ateneul-roman', 'Ateneul Român', img_ateneu, 'wikimedia', 'Diego Delso · Wikimedia Commons · CC BY-SA 4.0'),
    ('demo:cismigiu', 'Grădina Cișmigiu', img_cismigiu, 'wikimedia', 'Mastermindsro · Wikimedia Commons · CC BY-SA 3.0'),
    ('demo:herastrau', 'Parcul Regele Mihai I', img_park, 'wikimedia', 'Sido uku · Wikimedia Commons · CC BY-SA 3.0'),
    ('demo:lipscani', 'Strada Lipscani', img_lipscani, 'wikimedia', 'Radosław Botev · Wikimedia Commons · CC BY 3.0 pl');

  -- 5. Upcoming parties
  -- Alex's housewarming: private, at home, with "who brings what" and music.
  insert into events (host_id, title, theme, description, starts_at, place_name, address, lat, lng, area, visibility)
  values (alex, 'Housewarming pe Dorobanți', 'board games & cocktailuri',
          'Am terminat în sfârșit mutatul! Veniți să vedeți apartamentul. Scrieți mai jos ce aduceți, ca să nu luăm toți chipsuri.',
          demo_at(3, 20), 'Acasă la Alex', 'Str. Polonă 12, București', 44.4580, 26.0960, 'Dorobanți', 'private')
  returning id into e_house;
  perform demo_guests(e_house, 'going', array[ana, mihai, bianca]);
  perform demo_guests(e_house, 'invited', array[ioana, andrei]);
  perform demo_guests(e_house, 'declined', array[radu]);
  update event_guests set plus_ones = 1 where event_id = e_house and user_id = mihai;
  insert into potluck_items (event_id, name, category, sort, created_by) values (e_house, 'Băutură', 'drinks', 0, alex) returning id into c_drinks;
  insert into potluck_items (event_id, name, category, sort, created_by) values (e_house, 'Mâncare', 'food', 1, alex) returning id into c_food;
  insert into potluck_items (event_id, name, category, sort, created_by) values (e_house, 'Pahare & gheață', 'supplies', 2, alex) returning id into c_ice;
  insert into potluck_contributions (item_id, event_id, user_id, body) values
    (c_drinks, e_house, ana, 'prosecco, apă minerală'),
    (c_drinks, e_house, mihai, 'un bax de bere artizanală'),
    (c_food, e_house, mihai, 'pizza de casă (2 tăvi)'),
    (c_ice, e_house, bianca, 'pahare + 2 pungi de gheață');
  insert into event_tracks (event_id, user_id, url, platform, kind, title, thumbnail_url) values
    (e_house, alex, 'https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b', 'spotify', 'track', 'The Weeknd — Blinding Lights', null),
    (e_house, ana, 'https://www.youtube.com/watch?v=OPf0YbXqDm0', 'youtube', 'video', 'Mark Ronson — Uptown Funk ft. Bruno Mars', 'https://i.ytimg.com/vi/OPf0YbXqDm0/hqdefault.jpg'),
    (e_house, mihai, 'https://open.spotify.com/track/3n3Ppam7vgaVa1iaRUc9Lp', 'spotify', 'track', 'The Killers — Mr. Brightside', null),
    (e_house, bianca, 'https://www.youtube.com/watch?v=kJQP7kiw5Fk', 'youtube', 'video', 'Luis Fonsi — Despacito ft. Daddy Yankee', 'https://i.ytimg.com/vi/kJQP7kiw5Fk/hqdefault.jpg');

  -- Ana's birthday: Alex is invited and hasn't answered yet.
  insert into events (host_id, title, theme, description, starts_at, place_name, address, google_place_id, lat, lng, area,
                      visibility, venue_public, place_photo_url)
  values (ana, 'Ziua Anei', 'dress code: ceva auriu', 'Am rezervat masa mare din spate. Cadoul cel mai bun: să veniți!',
          demo_at(5, 21), 'Caru'' cu Bere', 'Strada Stavropoleos 5, București', 'demo:caru-cu-bere', 44.4321, 26.0981,
          'Centrul Vechi', 'private', true, img_caru)
  returning id into e_bday;
  perform demo_guests(e_bday, 'going', array[ioana, mihai, bianca]);
  perform demo_guests(e_bday, 'invited', array[alex]);

  -- Public parties for Discover.
  insert into events (host_id, title, theme, description, starts_at, place_name, address, google_place_id, lat, lng, area,
                      visibility, venue_public, place_photo_url, ticket_price, capacity)
  values (vlad, 'Techno în Centrul Vechi', 'line-up local până dimineața', 'Trei DJ locali, sunet bun și oameni faini. Biletul se plătește la intrare.',
          demo_at(2, 23), 'Strada Lipscani', 'Strada Lipscani 53, București', 'demo:lipscani', 44.4316, 26.1006, 'Centrul Vechi',
          'public', true, img_lipscani, 40, 150)
  returning id into e_techno;
  perform demo_guests(e_techno, 'going', array[sara, radu, mihai, teo]);

  saturday := demo_at((6 - extract(isodow from now() at time zone 'Europe/Bucharest')::int + 7) % 7, 16);
  if saturday < now() + interval '1 hour' then saturday := saturday + interval '7 days'; end if;
  insert into events (host_id, title, theme, description, starts_at, place_name, address, google_place_id, lat, lng, area,
                      visibility, venue_public, place_photo_url, capacity)
  values (sara, 'Picnic & vinyl în Herăstrău', 'adu o pătură, noi aducem pick-up-ul', 'Ne strângem lângă lac. Fiecare aduce câte ceva de ronțăit.',
          saturday, 'Parcul Regele Mihai I', 'Parcul Regele Mihai I, București', 'demo:herastrau', 44.4700, 26.0820, 'Herăstrău',
          'public', true, img_park, 30)
  returning id into e_picnic;
  perform demo_guests(e_picnic, 'going', array[teo, ioana, vlad, bianca]);

  insert into events (host_id, title, theme, description, starts_at, place_name, address, google_place_id, lat, lng, area,
                      visibility, venue_public, place_photo_url, ticket_price, capacity)
  values (teo, 'Karaoke la Hanul lui Manuc', 'hituri din 2000 încoace', 'Sunt nouă în oraș și vreau să cunosc oameni. Nu trebuie să știi să cânți!',
          demo_at(1, 20), 'Hanul lui Manuc', 'Strada Franceză 62-64, București', 'demo:hanul-lui-manuc', 44.42956, 26.10205,
          'Centrul Vechi', 'public', true, img_manuc, 25, 40)
  returning id into e_karaoke;
  perform demo_guests(e_karaoke, 'going', array[bianca, sara, andrei]);

  -- A home party: the address and the photo stay hidden, Discover shows the poster.
  insert into events (host_id, title, theme, description, starts_at, place_name, address, lat, lng, area, visibility, capacity)
  values (andrei, 'Board games & bere', 'Catan, Codenames, Dixit', 'Am o masă mare și prea multe jocuri. Adresa o vezi după ce intri.',
          demo_at(4, 19), 'Acasă la Andrei', 'Bd. Nicolae Grigorescu 20, București', 44.4230, 26.1740, 'Titan', 'public', 8)
  returning id into e_games;
  perform demo_guests(e_games, 'going', array[bianca, radu]);

  insert into events (host_id, title, theme, description, starts_at, place_name, address, google_place_id, lat, lng, area,
                      visibility, venue_public, place_photo_url, ticket_price, capacity)
  values (bianca, 'Concert de pian la Ateneu', 'mergem în grup, apoi la un vin', 'Avem bilete în același rând. După concert mergem pe o terasă.',
          demo_at(6, 19, 30), 'Ateneul Român', 'Strada Benjamin Franklin 1-3, București', 'demo:ateneul-roman', 44.4413, 26.0973,
          'Centrul Istoric', 'public', true, img_ateneu, 60, 12)
  returning id into e_piano;
  perform demo_guests(e_piano, 'going', array[ioana, sara, alex]);

  insert into events (host_id, title, theme, description, starts_at, place_name, address, google_place_id, lat, lng, area,
                      visibility, venue_public, place_photo_url, capacity)
  values (ioana, 'Jazz & vin în Cișmigiu', 'seară liniștită pe terasă', 'Un trio de jazz cântă pe terasă. Venim pentru muzică, rămânem pentru povești.',
          greatest(demo_at(0, 21), now() + interval '90 minutes'), 'Grădina Cișmigiu', 'Bd. Regina Elisabeta, București', 'demo:cismigiu',
          44.4370, 26.0907, 'Cișmigiu', 'public', true, img_cismigiu, 20)
  returning id into e_jazz;
  perform demo_guests(e_jazz, 'going', array[sara, bianca, mihai]);

  -- 6. Past parties, with "I was there" posts on profiles.
  insert into events (host_id, title, theme, starts_at, place_name, address, lat, lng, area, visibility, reminder_sent)
  values (alex, 'Petrecere de Halloween', 'costum obligatoriu', demo_at(-38, 21), 'Acasă la Alex', 'Str. Polonă 12, București',
          44.4580, 26.0960, 'Dorobanți', 'private', true)
  returning id into p_halloween;
  perform demo_guests(p_halloween, 'going', array[ana, mihai, radu, bianca]);

  insert into events (host_id, title, theme, starts_at, place_name, address, google_place_id, lat, lng, area, visibility,
                      venue_public, place_photo_url, reminder_sent)
  values (mihai, 'Vinyl night', 'numai anii ''80', demo_at(-17, 21), 'Caru'' cu Bere', 'Strada Stavropoleos 5, București',
          'demo:caru-cu-bere', 44.4321, 26.0981, 'Centrul Vechi', 'private', true, img_caru, true)
  returning id into p_vinyl;
  perform demo_guests(p_vinyl, 'going', array[alex, ana, radu]);

  insert into events (host_id, title, starts_at, place_name, address, google_place_id, lat, lng, area, visibility,
                      venue_public, place_photo_url, reminder_sent)
  values (ioana, 'Seară la Ateneu', demo_at(-9, 19), 'Ateneul Român', 'Strada Benjamin Franklin 1-3, București',
          'demo:ateneul-roman', 44.4413, 26.0973, 'Centrul Istoric', 'private', true, img_ateneu, true)
  returning id into p_concert;
  perform demo_guests(p_concert, 'going', array[alex, bianca]);

  insert into event_memories (event_id, user_id, caption) values
    (p_halloween, alex, 'Cel mai bun Halloween de până acum. Radu a venit ca Dracula, evident.'),
    (p_vinyl, alex, 'Mihai a pus numai viniluri din anii ''80 și n-a plecat nimeni până la 3.'),
    (p_concert, alex, 'Acustica de la Ateneu e altceva.'),
    (p_halloween, ana, 'Costumul de anul ăsta: Wednesday Addams.'),
    (p_vinyl, ana, null),
    (p_concert, bianca, 'Următorul concert îl alegem noi!');

  -- 7. Outings: a friend's tonight (Alex can say "I'm in"), and a stranger looking for company.
  insert into outings (author_id, venue_name, address, google_place_id, lat, lng, city, message, starts_at, expires_at, visibility, place_photo_url)
  values (radu, 'Caru'' cu Bere', 'Strada Stavropoleos 5, București', 'demo:caru-cu-bere', 44.4321, 26.0981, 'București',
          'Bere și mici după examen, cine vine?', now() + interval '2 hours', now() + interval '8 hours', 'friends', img_caru)
  returning id into o_beer;
  insert into outing_joins (outing_id, user_id) values (o_beer, mihai);

  insert into outings (author_id, venue_name, lat, lng, city, message, starts_at, expires_at, visibility)
  values (sara, null, 44.43, 26.10, 'București', 'Cine vine la o bere în Centrul Vechi diseară?',
          now() + interval '3 hours', now() + interval '9 hours', 'nearby');

  -- 8. Alex's bell: a friend request, an accepted request and answers to his party,
  --    next to the ones the triggers above already made (invite, "who brings what").
  insert into notifications (user_id, actor_id, kind, created_at) values (alex, teo, 'friend_request', now() - interval '2 hours');
  insert into notifications (user_id, actor_id, kind, created_at, read_at)
  values (alex, andrei, 'friend_accepted', now() - interval '3 days', now() - interval '3 days');
  insert into notifications (user_id, actor_id, kind, event_id, data, created_at)
  select alex, x, 'rsvp', e_house, '{"status": "going"}'::jsonb, now() - interval '1 day' from unnest(array[ana, bianca]) x;

  return 'Demo gata. Intră cu demo@pypa.example / pypa-demo-2026';
end;
$$;

revoke execute on function public.demo_at(int, int, int) from public, anon, authenticated;
revoke execute on function public.demo_user(text, text, text, text, text[]) from public, anon, authenticated;
revoke execute on function public.demo_friends(uuid, uuid, public.friend_status, uuid) from public, anon, authenticated;
revoke execute on function public.demo_guests(uuid, public.rsvp_status, uuid[]) from public, anon, authenticated;
revoke execute on function public.demo_reset() from public, anon, authenticated;
