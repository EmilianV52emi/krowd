import { PGlite } from '@electric-sql/pglite';
import { postgis } from '@electric-sql/pglite-postgis';
// Runs the real migration inside PGlite (Postgres + PostGIS in WASM) with a
// minimal Supabase-like auth/storage shim, then exercises RLS and RPCs as
// different users. No Docker needed:  npm run test:db
import { readFileSync } from 'node:fs';

// pg_cron isn't available in PGlite, so the cron migration is skipped.
const migrations = ['20261014000001_init.sql', '20261015000001_discover.sql', '20261016000001_bring_groups_feed.sql', '20261016000002_settings_devices.sql', '20261017000001_more_genres.sql', '20261017000002_memories.sql', '20261017000003_search_handles.sql', '20261017000004_party_tracks.sql', '20261017000005_outing_changes.sql', '20261207000001_venues.sql', '20261207000002_demo.sql', '20261207000003_share_posts.sql', '20261220000001_venue_photos_match.sql', '20261221000001_device_ids.sql', '20261221000002_split_bill.sql', '20261221000003_no_plus_ones.sql', '20261221000004_music_requests.sql', '20261221000005_cancel_event.sql', '20261221000006_delete_event.sql', '20261222000001_shopper.sql', '20261223000001_multi_bills.sql', '20261224000001_realtime_events.sql', '20261225000001_verified_organizers.sql', '20261226000001_friend_out_notifications.sql', '20261227000001_currency_county.sql', '20261228000001_multi_day_events.sql', '20261229000001_cohosts.sql', '20261230000001_guest_join.sql'].map((f) =>
  readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'),
);
const db = new PGlite({ extensions: { postgis } });

// --- minimal Supabase-like environment --------------------------------------
await db.exec(`
  create schema extensions;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select jsonb_build_object('sub', current_setting('request.jwt.claim.sub', true),
                                 'session_id', current_setting('request.jwt.claim.session_id', true)) $$;
  create table auth.sessions (
    id uuid primary key, user_id uuid references auth.users on delete cascade,
    created_at timestamptz default now(), updated_at timestamptz default now(),
    refreshed_at timestamp, user_agent text, not_after timestamptz
  );
  create role anon; create role authenticated;
  grant usage on schema public, extensions, auth to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
  create schema storage;
  grant usage on schema storage to authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql as
    $$ select string_to_array(name, '/') $$;
  create publication supabase_realtime;
  -- just enough of auth.users / identities / pgcrypto for demo_reset()
  alter table auth.users add column instance_id uuid, add column aud text, add column role text, add column email text,
    add column encrypted_password text, add column email_confirmed_at timestamptz, add column raw_app_meta_data jsonb,
    add column raw_user_meta_data jsonb, add column created_at timestamptz, add column updated_at timestamptz,
    add column confirmation_token text, add column recovery_token text, add column email_change_token_new text,
    add column email_change text, add column is_anonymous boolean not null default false;
  create table auth.identities (id uuid primary key, provider_id text, user_id uuid references auth.users on delete cascade,
    identity_data jsonb, provider text, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
  create function extensions.gen_salt(text) returns text language sql as $$ select 'salt' $$;
  create function extensions.crypt(text, text) returns text language sql as $$ select md5($1 || $2) $$;
  set search_path = public, extensions;
`);
for (const m of migrations) await db.exec(m);
await db.exec(migrations.at(-1)); // the newest migration must be safe to run twice
console.log('✔ migrations applied');

const U = {
  A: '00000000-0000-0000-0000-00000000000a',
  B: '00000000-0000-0000-0000-00000000000b',
  C: '00000000-0000-0000-0000-00000000000c',
  D: '00000000-0000-0000-0000-00000000000d',
};
let failures = 0;

async function as(user, sql, params = [], session = '') {
  await db.exec(
    `reset role; set request.jwt.claim.sub = '${user}'; set request.jwt.claim.session_id = '${session}'; set role authenticated;`,
  );
  try {
    return (await db.query(sql, params)).rows;
  } finally {
    await db.exec('reset role;');
  }
}
function check(name, cond, extra = '') {
  if (!cond) failures++;
  console.log(`${cond ? '✔' : '✘'} ${name}${extra ? '  ' + extra : ''}`);
}
async function expectError(name, fn, match) {
  try {
    await fn();
    check(name, false, '(no error raised)');
  } catch (e) {
    check(name, !match || e.message.includes(match), `→ ${e.message}`);
  }
}

for (const [k, id] of Object.entries(U)) {
  await db.query('insert into auth.users values ($1)', [id]);
  await as(id, `insert into profiles (id, username, display_name) values ($1, $2, $3)`, [id, `user_${k.toLowerCase()}`, `User ${k}`]);
}

// --- friendships ---------------------------------------------------------------
check('A sends request to B', (await as(U.A, 'select send_friend_request($1) s', [U.B]))[0].s === 'pending');
check('B sees incoming request', (await as(U.B, 'select * from incoming_friend_requests()')).length === 1);
await as(U.B, 'select respond_friend_request($1, true)', [U.A]);
check('A and B are friends', (await as(U.A, 'select friendship_status($1) s', [U.B]))[0].s === 'friends');
check('my_friends returns B', (await as(U.A, 'select username from my_friends()'))[0]?.username === 'user_b');
check('search finds user_c', (await as(U.A, `select * from search_profiles('user_c')`)).length === 1);

// --- events --------------------------------------------------------------------
const [ev] = await as(U.A, `insert into events (title, theme, starts_at, lat, lng, place_name)
  values ('Rooftop', 'Neon 80s', now() + interval '1 day', 44.43, 26.10, 'My place') returning id, invite_code`);
check('event created', !!ev.id);
check('host auto-added as going',
  (await as(U.A, 'select status from event_guests where event_id = $1 and user_id = $2', [ev.id, U.A]))[0]?.status === 'going');

await as(U.A, `insert into event_guests (event_id, user_id, invited_by) values ($1, $2, $3)`, [ev.id, U.B, U.A]);
check('B (friend) invited and can read event', (await as(U.B, 'select id from events where id = $1', [ev.id])).length === 1);
await expectError('A cannot invite non-friend C directly',
  () => as(U.A, `insert into event_guests (event_id, user_id, invited_by) values ($1, $2, $3)`, [ev.id, U.C, U.A]), 'row-level security');
check('C cannot see event before joining', (await as(U.C, 'select id from events where id = $1', [ev.id])).length === 0);
check('C sees invite preview', (await as(U.C, 'select * from event_preview_by_code($1)', [ev.invite_code])).length === 1);
await as(U.C, 'select join_event_by_code($1)', [ev.invite_code]);
check('C joined via code', (await as(U.C, 'select id from events where id = $1', [ev.id])).length === 1);

const upd = await as(U.B, `update events set title = 'hacked' where id = $1 returning id`, [ev.id]);
check('guest cannot edit event', upd.length === 0);
await expectError('guest cannot update own row directly (must use rsvp())',
  async () => { const r = await as(U.B, `update event_guests set status='going' where event_id=$1 and user_id=$2 returning 1`, [ev.id, U.B]); if (!r.length) throw new Error('blocked by RLS'); }, 'blocked');

// --- RSVP + vibe ---------------------------------------------------------------
await as(U.A, `select rsvp($1, 'going', 0, $2)`, [ev.id, { genres: ['house', 'pop'], energy: 4, era: 0.8 }]);
await as(U.B, `select rsvp($1, 'going', 1, $2)`, [ev.id, { genres: ['house', 'hip-hop', 'techno'], veto: 'Country', energy: 5, era: 0.6, request: 'Daft Punk - One More Time' }]);
await as(U.C, `select rsvp($1, 'maybe', 0, $2)`, [ev.id, { genres: ['country', 'pop'], energy: 2, era: 0.2 }]);
await expectError('invalid music prefs rejected',
  () => as(U.C, `select rsvp($1, 'maybe', 0, $2)`, [ev.id, { genres: Array.from({ length: 31 }, (_, i) => `g${i}`) }]), 'between 1 and 30');
await expectError('host cannot decline',
  () => as(U.A, `select rsvp($1, 'declined')`, [ev.id]), 'always going');

const [{ vibe_cache: vibe }] = await as(U.B, 'select vibe_cache from events where id = $1', [ev.id]);
console.log('  vibe =', JSON.stringify(vibe));
check('vibe ready with 3 respondents', vibe.ready === true && vibe.respondents === 3);
check('house is top genre', vibe.genres[0].genre === 'house');
check('country vetoed out of top genres', !vibe.genres.some((g) => g.genre === 'country') && vibe.avoid.includes('country'));
check('energy is weighted median (4: weights 0.5@2, 1@4, 1@5 — no +1s)', Number(vibe.energy) === 4, `got ${vibe.energy}`);
check('song request captured', vibe.requests.length === 1);
const many = ['country', 'pop', 'rock', 'indie', 'metal', 'latin', 'k-pop', 'jazz', 'funk', 'disco'];
await as(U.C, `select rsvp($1, 'maybe', 0, $2)`, [ev.id, { genres: many, energy: 2, era: 0.2 }]);
const [{ vibe_cache: vibe10 }] = await as(U.B, 'select vibe_cache from events where id = $1', [ev.id]);
check('a guest can pick 10 genres', (await as(U.C, 'select prefs from rsvp_music where event_id = $1 and user_id = $2', [ev.id, U.C]))[0].prefs.genres.length === 10);
check('10 picks spread one vote instead of multiplying it', vibe10.genres[0].genre === 'house' && !vibe10.genres.some((g) => g.genre === 'country'));

// --- potluck -------------------------------------------------------------------
const [item] = await as(U.A, `insert into potluck_items (event_id, name, category, qty_needed) values ($1, 'Ice bags', 'supplies', 2) returning id`, [ev.id]);
await expectError('guest cannot add items', () => as(U.B, `insert into potluck_items (event_id, name) values ($1, 'x')`, [ev.id]), 'row-level security');
check('B claims 2 → 0 left', (await as(U.B, 'select claim_item($1, 2) r', [item.id]))[0].r === 0);
await expectError('C cannot over-claim', () => as(U.C, 'select claim_item($1, 1)', [item.id]), 'Only 0 left');
check('B lowers claim to 1 → 1 left', (await as(U.B, 'select claim_item($1, 1) r', [item.id]))[0].r === 1);
check('C claims the last one', (await as(U.C, 'select claim_item($1, 1) r', [item.id]))[0].r === 0);
await as(U.C, `select rsvp($1, 'declined')`, [ev.id]);
check('declining releases claims', (await as(U.A, 'select count(*)::int n from potluck_claims where item_id = $1', [item.id]))[0].n === 1);
await expectError('declined guest cannot claim', () => as(U.C, 'select claim_item($1, 1)', [item.id]), 'RSVP');

// --- outings -------------------------------------------------------------------
const mk = (user, vis, aud = []) => as(user,
  `select create_outing('Club X', 44.4268, 26.1025, now() + interval '2 hours', $1::outing_visibility, null, null, 'Bucharest', 'Who''s in?', null, $2::uuid[]) id`,
  [vis, aud]);
const [{ id: oFriends }] = await mk(U.A, 'friends');
const [{ id: oNearby }] = await mk(U.A, 'nearby');
const [{ id: oSpecific }] = await mk(U.A, 'specific', [U.B]);
await expectError('specific audience must be friends', () => mk(U.A, 'specific', [U.C]), 'row-level security');

const feedB = (await as(U.B, 'select id from feed_outings()')).map((r) => r.id);
check('B feed has friends+nearby+specific', [oFriends, oNearby, oSpecific].every((id) => feedB.includes(id)), `(${feedB.length})`);
const feedC = (await as(U.C, 'select id from feed_outings()')).map((r) => r.id);
check('C feed is empty (not a friend)', feedC.length === 0);
const nearC = (await as(U.C, 'select id from nearby_outings(44.43, 26.10, 5000)')).map((r) => r.id);
check('C sees only the nearby outing on radar', nearC.length === 1 && nearC[0] === oNearby);
check('C far away sees nothing', (await as(U.C, 'select id from nearby_outings(51.5, -0.12, 5000)')).length === 0);
check('C cannot open the specific outing', (await as(U.C, 'select id from outings where id = $1', [oSpecific])).length === 0);

await as(U.C, 'insert into outing_joins (outing_id, user_id) values ($1, $2)', [oNearby, U.C]);
const [card] = await as(U.A, 'select join_count, joined_by_me from outing_cards where id = $1', [oNearby]);
check('join counted', Number(card.join_count) === 1 && card.joined_by_me === false);
await expectError('C cannot join a friends-only outing',
  () => as(U.C, 'insert into outing_joins (outing_id, user_id) values ($1, $2)', [oFriends, U.C]), 'row-level security');

// --- blocking ------------------------------------------------------------------
await as(U.A, 'select block_user($1)', [U.C]);
check('blocked C no longer sees A on radar', (await as(U.C, 'select id from nearby_outings(44.43, 26.10, 5000)')).length === 0);
check('block removed C\'s join', (await as(U.A, 'select count(*)::int n from outing_joins where outing_id = $1', [oNearby]))[0].n === 0);
check('C cannot see A profile', (await as(U.C, 'select id from profiles where id = $1', [U.A])).length === 0);
await expectError('C cannot friend A', () => as(U.C, 'select send_friend_request($1)', [U.A]), 'Not allowed');

// --- notifications & jobs --------------------------------------------------------
const kinds = (await as(U.A, 'select kind from notifications order by created_at')).map((r) => r.kind);
console.log('  A notifications:', kinds.join(', '));
check('A got rsvp + potluck + outing_join notifications',
  ['friend_accepted', 'rsvp', 'potluck_claim', 'outing_join'].every((k) => kinds.includes(k)));
check('B got invite notification', (await as(U.B, `select 1 from notifications where kind = 'event_invite'`)).length === 1);
check('B cannot read A notifications', (await as(U.B, 'select 1 from notifications where user_id = $1', [U.A])).length === 0);
await expectError('API cannot call internal compute_event_vibe', () => as(U.B, 'select compute_event_vibe($1)', [ev.id]), 'permission denied');

await db.query(`update events set starts_at = now() + interval '1 hour' where id = $1`, [ev.id]);
await db.query('select send_event_reminders()');
check('reminders sent to going/maybe guests',
  (await db.query(`select count(*)::int n from notifications where kind = 'event_reminder'`)).rows[0].n === 2);

// --- discover: public parties & open outings -------------------------------------
const [pub] = await as(U.B, `insert into events (title, starts_at, lat, lng, place_name, address, area, visibility, capacity)
  values ('Open house', now() + interval '1 day', 44.4401, 26.0952, 'Flat 3', 'Str. Secretă 7', 'Cotroceni', 'public', 3) returning id`);
const found = await as(U.D, 'select * from discover_events(44.44, 26.10, 5000)');
check('D (no friends) discovers the public party', found.length === 1 && found[0].id === pub.id && found[0].area === 'Cotroceni');
check('discover card hides the address', !('address' in found[0]) && !('place_name' in found[0]));
check('discover location is rounded', found[0].approx_lat === 44.44 && found[0].approx_lng === 26.1);
check('private parties are not discoverable', !found.some((e) => e.title === 'Rooftop'));
check('far away sees no public party', (await as(U.D, 'select id from discover_events(51.5, -0.12, 5000)')).length === 0);
check('D cannot read the event row before joining', (await as(U.D, 'select id from events where id = $1', [pub.id])).length === 0);
check('D sees the public preview', (await as(U.D, 'select * from public_event_preview($1)', [pub.id])).length === 1);
await as(U.D, 'select join_public_event($1)', [pub.id]);
check('D joined as going and now sees the address',
  (await as(U.D, 'select address from events where id = $1', [pub.id]))[0]?.address === 'Str. Secretă 7');
check('B got a notification about D joining',
  (await as(U.B, `select 1 from notifications where kind = 'rsvp' and actor_id = $1`, [U.D])).length === 1);
await as(U.D, `select rsvp($1, 'going', 1)`, [pub.id]);
check('a +1 from an old app is ignored: only people on the list count',
  (await as(U.D, 'select going_count from discover_events(44.44, 26.10, 5000)'))[0].going_count === 2
  && (await as(U.D, 'select plus_ones from event_guests where event_id = $1 and user_id = $2', [pub.id, U.D]))[0].plus_ones === 0);
await as(U.B, 'update events set capacity = 2 where id = $1', [pub.id]);
await expectError('a full party cannot be joined', () => as(U.A, 'select join_public_event($1)', [pub.id]), 'full');
await expectError('a private party cannot be joined publicly', () => as(U.D, 'select join_public_event($1)', [ev.id]), 'not open');
await as(U.B, 'select block_user($1)', [U.C]);
check('blocked users do not discover the host', (await as(U.C, 'select id from discover_events(44.44, 26.10, 5000)')).length === 0);
await expectError('blocked users cannot join', () => as(U.C, 'select join_public_event($1)', [pub.id]), 'Not allowed');

const [{ id: oOpen }] = await as(U.D,
  `select create_outing(null, 44.44, 26.10, now() + interval '1 hour', 'nearby', null, null, 'Bucharest', 'Anyone up for a drink?') id`);
check('outing without a venue ("who\'s in?")',
  (await as(U.A, 'select venue_name from nearby_outings(44.44, 26.10, 5000) where id = $1', [oOpen]))[0]?.venue_name === null);

// --- who brings what ----------------------------------------------------------
const [cat] = await as(U.A, `insert into potluck_items (event_id, name, category) values ($1, 'Băutură', 'drinks') returning id`, [ev.id]);
await as(U.B, `insert into potluck_contributions (item_id, event_id, body) values ($1, $2, 'vodka, apă minerală, vin')`, [cat.id, ev.id]);
check('guest writes what they bring, host sees it',
  (await as(U.A, 'select body from potluck_contributions where item_id = $1', [cat.id]))[0]?.body === 'vodka, apă minerală, vin');
check('host is told what B brings',
  (await as(U.A, `select 1 from notifications where kind = 'potluck_claim' and data->>'item' = 'vodka, apă minerală, vin' and data->>'category' = 'Băutură'`)).length === 1);
await expectError('declined guest cannot bring anything',
  () => as(U.C, `insert into potluck_contributions (item_id, event_id, body) values ($1, $2, 'x')`, [cat.id, ev.id]), 'row-level security');
await expectError('non-guest cannot bring anything',
  () => as(U.D, `insert into potluck_contributions (item_id, event_id, body) values ($1, $2, 'x')`, [cat.id, ev.id]), 'row-level security');
await expectError('a category must belong to the same party',
  () => as(U.B, `insert into potluck_contributions (item_id, event_id, body) values ($1, $2, 'x')`, [cat.id, pub.id]), 'row-level security');
check('others cannot delete my contribution',
  (await as(U.C, 'delete from potluck_contributions where item_id = $1 returning 1', [cat.id])).length === 0);
await as(U.B, `select rsvp($1, 'declined')`, [ev.id]);
check('declining removes what you were bringing',
  (await as(U.A, 'select count(*)::int n from potluck_contributions where event_id = $1', [ev.id]))[0].n === 0);

// --- friend groups -------------------------------------------------------------
const [grp] = await as(U.A, `insert into friend_groups (name) values ('Facultate') returning id, owner_id`);
check('group belongs to its creator', grp.owner_id === U.A);
await as(U.A, 'insert into friend_group_members (group_id, user_id) values ($1, $2)', [grp.id, U.B]);
check('A adds friend B to the group', (await as(U.A, 'select user_id from friend_group_members where group_id = $1', [grp.id])).length === 1);
await expectError('only friends can be added to a group',
  () => as(U.A, 'insert into friend_group_members (group_id, user_id) values ($1, $2)', [grp.id, U.D]), 'row-level security');
check("B cannot see A's groups", (await as(U.B, 'select 1 from friend_groups')).length === 0);
await expectError("B cannot add people to A's group",
  () => as(U.B, 'insert into friend_group_members (group_id, user_id) values ($1, $2)', [grp.id, U.B]), 'row-level security');
await as(U.A, 'select remove_friend($1)', [U.B]);
check('unfriending takes B out of the group',
  (await as(U.A, 'select count(*)::int n from friend_group_members where group_id = $1', [grp.id]))[0].n === 0);
check("B cannot delete A's group (0 rows, which the app reports as an error)",
  (await as(U.B, 'delete from friend_groups where id = $1 returning id', [grp.id])).length === 0);
check('the creator deletes their group',
  (await as(U.A, 'delete from friend_groups where id = $1 returning id', [grp.id])).length === 1);

// --- feed: banner + price ------------------------------------------------------
await db.query(`update events set place_name = 'Interbelic', place_photo_url = 'https://img/interbelic.jpg',
  venue_public = true, ticket_price = 50 where id = $1`, [pub.id]);
let [post] = await as(U.D, 'select venue_name, banner_url, ticket_price from discover_events(44.44, 26.10, 5000)');
check('a venue shows its name, Google photo and price',
  post.venue_name === 'Interbelic' && post.banner_url === 'https://img/interbelic.jpg' && Number(post.ticket_price) === 50);
await db.query(`update events set cover_url = 'https://img/custom.jpg' where id = $1`, [pub.id]);
[post] = await as(U.D, 'select banner_url from discover_events(44.44, 26.10, 5000)');
check("the host's own banner wins over the Google photo", post.banner_url === 'https://img/custom.jpg');
await db.query(`update events set cover_url = null, venue_public = false where id = $1`, [pub.id]);
[post] = await as(U.D, 'select venue_name, banner_url from public_event_preview($1)', [pub.id]);
check('a home party hides its place name and photo', post.venue_name === null && post.banner_url === null);
const [{ id: oPhoto }] = await as(U.D,
  `select create_outing('Interbelic', 44.44, 26.10, now() + interval '1 hour', 'nearby', p_place_photo_url => 'https://img/i.jpg') id`);
check('an outing keeps the venue photo',
  (await as(U.D, 'select place_photo_url from outing_cards where id = $1', [oPhoto]))[0]?.place_photo_url === 'https://img/i.jpg');

// --- privacy & cleanup ---------------------------------------------------------
check('B reads own music answers', (await as(U.B, 'select prefs from rsvp_music where event_id = $1', [ev.id])).length === 1);
check("B cannot read anyone else's music answers", (await as(U.B, 'select 1 from rsvp_music where user_id <> $1', [U.B])).length === 0);
await as(U.A, 'delete from events where id = $1', [ev.id]);
check('host can delete event (cascades cleanly)', (await db.query('select count(*)::int n from event_guests where event_id = $1', [ev.id])).rows[0].n === 0);

// --- settings: connected devices -------------------------------------------------
const S = { phone: '00000000-0000-0000-0000-0000000005a1', laptop: '00000000-0000-0000-0000-0000000005a2', b: '00000000-0000-0000-0000-0000000005b1' };
await db.query(`insert into auth.sessions (id, user_id, user_agent) values ($1, $4, 'okhttp/4.12'), ($2, $4, 'Mozilla/5.0'), ($3, $5, 'okhttp/4.12')`,
  [S.phone, S.laptop, S.b, U.A, U.B]);
await as(U.A, `select touch_device('Pixel 8 · Android 15', 'android')`, [], S.phone);
await as(U.A, `select touch_device('Chrome · Windows', 'web')`, [], S.laptop);
let sessions = await as(U.A, 'select * from my_sessions()', [], S.phone);
check('A sees both devices, named', sessions.length === 2 && sessions.some((x) => x.label === 'Chrome · Windows'));
check('the device in use comes first, marked current', sessions[0].id === S.phone && sessions[0].is_current && !sessions[1].is_current);
check('A cannot read user_devices directly', (await as(U.A, 'select 1 from user_devices')).length === 0);
check("B doesn't see A's devices", (await as(U.B, 'select * from my_sessions()', [], S.b)).length === 1);
await as(U.B, 'select revoke_session($1)', [S.laptop], S.b);
check("B cannot sign A's laptop out", (await db.query('select 1 from auth.sessions where id = $1', [S.laptop])).rows.length === 1);
await as(U.A, 'select revoke_session($1)', [S.laptop], S.phone);
sessions = await as(U.A, 'select * from my_sessions()', [], S.phone);
check('A signs the laptop out', sessions.length === 1 && sessions[0].id === S.phone);
check('its device name is gone too', (await db.query('select 1 from user_devices where session_id = $1', [S.laptop])).rows.length === 0);
// Same phone signs in again (new session, same device_id): one row, the old session ends.
{
  const P1 = '00000000-0000-0000-0000-0000000005c1', P2 = '00000000-0000-0000-0000-0000000005c2', X = '00000000-0000-0000-0000-0000000005c3';
  await db.query(`insert into auth.sessions (id, user_id, user_agent) values ($1, $3, 'iPhone'), ($2, $3, 'iPhone')`, [P1, P2, U.A]);
  await as(U.A, `select touch_device('Safari · iOS', 'web', 'dev-iphone-123')`, [], P1);
  await as(U.A, `select touch_device('Safari · iOS', 'web', 'dev-iphone-123')`, [], P2);
  const list = await as(U.A, 'select * from my_sessions()', [], P2);
  check('signing in again on the same device leaves one row for it', list.filter((x) => x.label === 'Safari · iOS').length === 1 && list[0].id === P2);
  check("and ends that device's older session", (await db.query('select 1 from auth.sessions where id = $1', [P1])).rows.length === 0);
  check('old app versions (2 arguments) still work', (await as(U.A, `select touch_device('Old', 'web')`, [], S.phone)).length === 1);
  await db.query(`insert into auth.sessions (id, user_id, user_agent, not_after) values ($1, $2, 'x', now() - interval '1 day')`, [X, U.A]);
  check('expired sessions are not listed', !(await as(U.A, 'select id from my_sessions()', [], P2)).some((x) => x.id === X));
}
await expectError('anon cannot list sessions', async () => {
  await db.exec('set role anon;');
  try {
    await db.query('select * from my_sessions()');
  } finally {
    await db.exec('reset role;');
  }
}, 'permission denied');

// --- "I was there" memories ------------------------------------------------------
const [past] = await as(U.A, `insert into events (title, starts_at, lat, lng, place_name, area, cover_url)
  values ('Metallica', now() - interval '2 days', 44.4, 26.1, 'Strada Secretă 5', 'Băneasa', 'https://img/m.jpg') returning id`);
await db.query(`insert into event_guests (event_id, user_id, status) values ($1, $2, 'going'), ($1, $3, 'maybe')`, [past.id, U.B, U.C]);
const [mem] = await as(U.B, `insert into event_memories (event_id, photo_url, caption) values ($1, 'https://img/me.jpg', 'Best night') returning *`, [past.id]);
check('a guest who was going can post they were there', mem?.title === 'Metallica');
check('a home party keeps its area, not the street', mem.place_name === 'Băneasa' && mem.banner_url === 'https://img/m.jpg');
await expectError('a "maybe" guest cannot', () => as(U.C, 'insert into event_memories (event_id) values ($1)', [past.id]), 'row-level security');
await expectError('someone not on the list cannot', () => as(U.D, 'insert into event_memories (event_id) values ($1)', [past.id]), 'row-level security');
await expectError('one post per party', () => as(U.B, 'insert into event_memories (event_id) values ($1)', [past.id]), 'duplicate');
const [future] = await as(U.A, `insert into events (title, starts_at) values ('Later', now() + interval '2 days') returning id`);
await expectError('not before the party starts', () => as(U.A, 'insert into event_memories (event_id) values ($1)', [future.id]), 'row-level security');
await as(U.B, `update event_memories set caption = 'Still the best', title = 'Faked' where id = $1`, [mem.id]);
const [edited] = await as(U.B, 'select caption, title from event_memories where id = $1', [mem.id]);
check('caption can change, the party copy cannot', edited.caption === 'Still the best' && edited.title === 'Metallica');
await db.query(`delete from friendships where user_a = least($1::uuid, $2::uuid) and user_b = greatest($1::uuid, $2::uuid)`, [U.A, U.B]);
await db.query(`insert into friendships (user_a, user_b, status, requested_by) values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), 'accepted', $1)`, [U.A, U.B]);
check('a friend sees the post', (await as(U.A, 'select 1 from event_memories where id = $1', [mem.id])).length === 1);
check('anyone visiting the profile sees it too', (await as(U.D, 'select 1 from event_memories where id = $1', [mem.id])).length === 1);
await db.query(`delete from friendships where user_a = least($1::uuid, $2::uuid) and user_b = greatest($1::uuid, $2::uuid)`, [U.B, U.D]);
await db.query(`insert into friendships (user_a, user_b, status, requested_by) values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), 'blocked', $1)`, [U.B, U.D]);
check('but not someone B blocked', (await as(U.D, 'select 1 from event_memories where id = $1', [mem.id])).length === 0);
await db.query(`delete from friendships where user_a = least($1::uuid, $2::uuid) and user_b = greatest($1::uuid, $2::uuid)`, [U.B, U.D]);
await expectError('others cannot delete it', async () => {
  const r = await as(U.A, 'delete from event_memories where id = $1 returning 1', [mem.id]);
  if (!r.length) throw new Error('blocked by RLS');
}, 'blocked');
await as(U.A, 'delete from events where id = $1', [past.id]);
const kept = await as(U.B, 'select event_id, title from event_memories where id = $1', [mem.id]);
check('the post outlives the deleted party', kept.length === 1 && kept[0].event_id === null && kept[0].title === 'Metallica');

// --- search by @username -------------------------------------------------------------
const names = async (q) => (await as(U.A, 'select username from search_profiles($1)', [q])).map((r) => r.username);
check('@user_d finds exactly that username', JSON.stringify(await names('@user_d')) === '["user_d"]');
check('@ with a prefix lists matching usernames', (await names('@user_')).length >= 2);
check("@ doesn't search names", (await names('@User D')).length === 0);
check('a plain name still works', (await names('User D')).includes('user_d'));
check('someone you blocked never shows up', (await names('@user_c')).length === 0);
check('"_" is a letter, not a wildcard', (await names('@userxc')).length === 0 && (await names('@user_b')).length === 1);

// --- music links ----------------------------------------------------------------------
const [mix] = await as(U.A, `insert into events (title, starts_at) values ('Mix night', now() + interval '1 day') returning id`);
await db.query(`insert into event_guests (event_id, user_id, status) values ($1, $2, 'going'), ($1, $3, 'invited')`, [mix.id, U.B, U.D]);
const addTrack = (u, url, platform = 'spotify') =>
  as(u, 'insert into event_tracks (event_id, url, platform, kind) values ($1, $2, $3, $4) returning id', [mix.id, url, platform, 'playlist']);
const [tr] = await addTrack(U.B, 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M');
check('a going guest shares a Spotify playlist', !!tr?.id);
check('the host shares a YouTube link', (await addTrack(U.A, 'https://youtu.be/dQw4w9WgXcQ', 'youtube')).length === 1);
await expectError('only Spotify / YouTube links', () => addTrack(U.B, 'https://evil.example.com/x'), 'event_tracks_url_check');
await expectError('an invited guest who has not answered cannot', () => addTrack(U.D, 'https://open.spotify.com/track/abc'), 'row-level security');
check('guests see the links', (await as(U.D, 'select 1 from event_tracks where event_id = $1', [mix.id])).length === 2);
check('people not on the list do not', (await as(U.C, 'select 1 from event_tracks where event_id = $1', [mix.id])).length === 0);
for (let i = 0; i < 9; i++) await addTrack(U.B, `https://open.spotify.com/track/t${i}`);
await expectError('at most 10 links each', () => addTrack(U.B, 'https://open.spotify.com/track/eleven'), 'up to 10');
await as(U.A, 'delete from event_tracks where id = $1', [tr.id]);
check('the host can remove a link', (await db.query('select 1 from event_tracks where id = $1', [tr.id])).rows.length === 0);
check('song suggestions are on by default', (await as(U.A, 'select music_requests_enabled m from events where id = $1', [mix.id]))[0].m === true);
check('a guest cannot turn song suggestions off', (await as(U.B, 'update events set music_requests_enabled = false where id = $1 returning 1', [mix.id])).length === 0);
await as(U.A, 'update events set music_requests_enabled = false where id = $1', [mix.id]);
await as(U.A, 'delete from event_tracks where event_id = $1 and user_id = $2 and url like $3', [mix.id, U.B, '%/t0']);
await expectError('with song suggestions off, a going guest cannot share a link',
  () => addTrack(U.B, 'https://open.spotify.com/track/off'), 'row-level security');
check('links shared before stay visible', (await as(U.B, 'select 1 from event_tracks where event_id = $1', [mix.id])).length > 0);
await as(U.A, 'update events set music_requests_enabled = true where id = $1', [mix.id]);
check('turned back on, sharing works again', (await addTrack(U.B, 'https://open.spotify.com/track/on')).length === 1);

// --- moving / cancelling a night out -----------------------------------------------------
const mkOuting = async (hours) =>
  (await as(U.A, `select create_outing('Control Club', 44.43, 26.10, now() + ($1 || ' hours')::interval, 'nearby') id`, [String(hours)]))[0].id;
const night = await mkOuting(24);
await as(U.B, 'insert into outing_joins (outing_id, user_id) values ($1, $2)', [night, U.B]);
const notifsOf = async (u, kind) => (await as(u, 'select data from notifications where kind = $1 order by created_at desc', [kind])).map((r) => r.data);
await as(U.A, `select change_outing($1, now() + interval '26 hours', 'Interbelic', 44.43, 26.1, 'Lipscani 17', null, 'București')`, [night]);
const [moved] = await as(U.A, 'select venue_name, changed_at, expires_at - starts_at as len from outing_cards where id = $1', [night]);
check('the author moves it once (place + time)', moved.venue_name === 'Interbelic' && moved.changed_at !== null);
check('those coming hear about the move', (await notifsOf(U.B, 'outing_changed'))[0]?.venue === 'Interbelic');
await expectError('but only once', () => as(U.A, `select change_outing($1, now() + interval '30 hours')`, [night]), 'already_changed');
await expectError('nobody else can move it', () => as(U.B, `select change_outing($1, now() + interval '30 hours')`, [night]), 'Only the person');
const soon = await mkOuting(3);
await expectError('no changes in the last 5 hours', () => as(U.A, `select change_outing($1, now() + interval '4 hours')`, [soon]), 'too_late');
check('no editing around the rule with a plain update', (await as(U.A, `update outings set venue_name = 'X' where id = $1 returning 1`, [soon])).length === 0);
await as(U.A, 'delete from outings where id = $1', [night]);
const cancelled = (await notifsOf(U.B, 'outing_cancelled'))[0];
check('cancelling tells everyone coming', cancelled?.venue === 'Interbelic');
await as(U.A, 'delete from outings where id = $1', [soon]);
check('nobody joined → nobody is told', (await notifsOf(U.B, 'outing_cancelled')).length === 1);

// --- venue photo library -------------------------------------------------------------------
const venueEvent = async (cover, placeId = 'g:interbelic', isVenue = true) =>
  (await as(U.A, `insert into events (title, starts_at, lat, lng, place_name, google_place_id, venue_public, cover_url)
                  values ('V', now() + interval '1 day', 44.43, 26.10, 'Interbelic', $1, $2, $3) returning id`, [placeId, isVenue, cover]))[0].id;
await venueEvent(null);
check('no banner, no venue photo', (await db.query(`select 1 from venues where place_id = 'g:interbelic'`)).rows.length === 0);
await venueEvent('https://img/first.jpg');
let [venue] = (await db.query(`select photo_url, photo_source, photo_by from venues where place_id = 'g:interbelic'`)).rows;
check("the first host's banner becomes the venue photo", venue?.photo_url === 'https://img/first.jpg' && venue.photo_source === 'community' && venue.photo_by === U.A);
await venueEvent('https://img/second.jpg');
[venue] = (await db.query(`select photo_url from venues where place_id = 'g:interbelic'`)).rows;
check('a later banner does not replace it', venue.photo_url === 'https://img/first.jpg');
await venueEvent('https://img/home.jpg', 'g:home', false);
check("a home party's banner never becomes a venue photo", (await db.query(`select 1 from venues where place_id = 'g:home'`)).rows.length === 0);
check('signed-in users can read photo credits', (await as(U.B, `select photo_url from venues where place_id = 'g:interbelic'`)).length === 1);
await expectError('but cannot write them', () => as(U.B, `insert into venues (place_id, photo_url) values ('x', 'y')`), 'row-level security');

// --- demo data -----------------------------------------------------------------------------
await db.query('select demo_reset()');
await db.query('select demo_reset()'); // twice: the reset must clean up after itself
const count = async (sql) => Number((await db.query(sql)).rows[0].n);
check('demo: 10 accounts, each with a profile', (await count(`select count(*) n from auth.users u join profiles p using (id) where u.email like '%@pypa.example'`)) === 10);
const [{ id: DEMO }] = (await db.query(`select id from auth.users where email = 'demo@pypa.example'`)).rows;
check('demo: the presenter has 6 friends and a request waiting',
  (await as(DEMO, 'select count(*) n from my_friends()'))[0].n == 6 && (await as(DEMO, 'select count(*) n from incoming_friend_requests()'))[0].n == 1);
const demoFeed = await as(DEMO, 'select title, banner_url from discover_events(44.4355, 26.1025, 50000)');
check('demo: Discover in Bucharest is full', demoFeed.length >= 6, `(${demoFeed.length} public parties)`);
check('demo: venue parties have photos, the home party has none',
  demoFeed.filter((e) => e.banner_url).length >= 5 && demoFeed.some((e) => e.title === 'Board games & bere' && !e.banner_url));
check('demo: who brings what + music on the housewarming',
  (await count(`select count(*) n from potluck_contributions`)) === 4 && (await count(`select count(*) n from event_tracks t join events e on e.id = t.event_id where e.title = 'Housewarming pe Dorobanți'`)) === 4);
check('demo: "I was there" posts on the profile', (await as(DEMO, 'select count(*) n from event_memories where user_id = auth.uid()'))[0].n == 3);
check('demo: a friend going out tonight', (await as(DEMO, 'select count(*) n from feed_outings() where author_id <> auth.uid()'))[0].n >= 1);
const bell = await as(DEMO, 'select kind from notifications where read_at is null');
check('demo: unread notifications waiting', bell.length >= 4, `(${bell.map((n) => n.kind).join(', ')})`);
check('demo: credits for the venue photos', (await count(`select count(*) n from venues where place_id like 'demo:%' and photo_credit like '%Wikimedia%'`)) === 6);
check('demo: real accounts untouched', (await count(`select count(*) n from profiles where id in ('${U.A}', '${U.B}')`)) === 2);

// --- sharing a post with friends -----------------------------------------------------------
{
  const id = async (email) => (await db.query('select id from auth.users where email = $1', [email])).rows[0].id;
  const [alex, ana, teo, vlad] = await Promise.all(['demo', 'ana', 'teo', 'vlad'].map((n) => id(`${n}@pypa.example`)));
  const eventId = async (title) => (await db.query('select id from events where title = $1', [title])).rows[0].id;
  const karaoke = await eventId('Karaoke la Hanul lui Manuc');
  const sent = await as(alex, 'select share_post(p_event => $1, p_to => $2) n', [karaoke, [ana, teo, vlad, alex]]);
  check('a public party goes only to my friends (not strangers, not me)', sent[0].n === 1);
  const [note] = await as(ana, `select data from notifications where kind = 'post_shared' and event_id = $1`, [karaoke]);
  check('the friend is told who shared what', note?.data.title === 'Karaoke la Hanul lui Manuc');
  check('the same post reaches them once a day', (await as(alex, 'select share_post(p_event => $1, p_to => $2) n', [karaoke, [ana]]))[0].n === 0);
  const birthday = await eventId('Ziua Anei');
  await expectError('a private party cannot be shared', () => as(alex, 'select share_post(p_event => $1, p_to => $2)', [birthday, [ana]]), "can't be shared");
  const mihai = await id('mihai@pypa.example');
  const beer = (await db.query(`select id from outings where message like 'Bere și mici%'`)).rows[0].id;
  check("Radu's friends-only night out reaches Mihai (Radu's friend too)", (await as(alex, 'select share_post(p_outing => $1, p_to => $2) n', [beer, [mihai]]))[0].n === 1);
  check('but not Ana, who could not open it', (await as(alex, 'select share_post(p_outing => $1, p_to => $2) n', [beer, [ana]]))[0].n === 0);
}

// --- venue photos matched by name, and backfilled -----------------------------------------
{
  const key = async (n) => (await db.query('select venue_key($1) k', [n])).rows[0].k;
  check('venue names compare without case, diacritics or "Club"',
    (await key('  Club EXPIRAT ')) === 'expirat' && (await key("Caru' cu Bere")) === 'caru cu bere' && (await key('Grădina Cișmigiu')) === 'gradina cismigiu');
  const [late] = await as(U.A, `insert into events (title, starts_at, lat, lng, place_name, google_place_id, venue_public, visibility)
    values ('Late photo', now() + interval '3 days', 44.4378, 26.1003, 'Expirat', 'osm:N999', true, 'public') returning id, place_photo_url`);
  check('a venue with no photo yet leaves the banner empty', late.place_photo_url === null);
  await db.query(`insert into venues (place_id, name, lat, lng, photo_url, photo_source) values
    ('pypa:expirat', 'Club Expirat', 44.4379, 26.1004, 'https://img/venues/expirat.jpg', 'pypa')`);
  check('adding the photo later fills the party already posted (other id, name match)',
    (await db.query('select place_photo_url from events where id = $1', [late.id])).rows[0].place_photo_url === 'https://img/venues/expirat.jpg');
  const [next] = await as(U.B, `insert into events (title, starts_at, lat, lng, place_name, venue_public, visibility)
    values ('Next', now() + interval '4 days', 44.4377, 26.1001, 'expirat', true, 'public') returning place_photo_url`);
  check('a new party there gets it when saved', next.place_photo_url === 'https://img/venues/expirat.jpg');
  const [far] = await as(U.B, `insert into events (title, starts_at, lat, lng, place_name, venue_public, visibility)
    values ('Far', now() + interval '4 days', 46.77, 23.59, 'Expirat', true, 'public') returning place_photo_url`);
  check('but not a same-named place in another city', far.place_photo_url === null);
  const [home] = await as(U.B, `insert into events (title, starts_at, lat, lng, place_name, venue_public, visibility)
    values ('Home', now() + interval '4 days', 44.4377, 26.1001, 'Expirat', false, 'private') returning place_photo_url`);
  check('nor a home party', home.place_photo_url === null);
  const [m] = await as(U.B, `select * from match_venue(null, 'Expirat Bucuresti', 44.4378, 26.1003)`);
  check('a longer name nearby still matches', m?.place_id === 'pypa:expirat');
  const [o] = await as(U.B, `select create_outing('Expirat', 44.4378, 26.1003, now() + interval '1 hour', 'nearby') id`);
  check('a night out there gets it too',
    (await db.query('select place_photo_url from outings where id = $1', [o.id])).rows[0].place_photo_url === 'https://img/venues/expirat.jpg');
  const [bucket] = (await db.query(`select public from storage.buckets where id = 'venues'`)).rows;
  check('a public venues bucket exists', bucket?.public === true);
}

// --- split bill: schema guard. The app relies on all of this with no fallback, so if
// 20261221000002_split_bill.sql is removed (or dropped from `migrations`), fail loudly.
{
  const cols = (await db.query(`select table_name || '.' || column_name c from information_schema.columns
    where table_schema = 'public' and (table_name, column_name) in
      (('events', 'split_bill_enabled'), ('potluck_items', 'mode'), ('potluck_contributions', 'is_purchased'),
       ('event_bills', 'total_amount'), ('event_bills', 'split_count'), ('event_bills', 'receipt_path'),
       ('event_bills', 'id'), ('event_bills', 'paid_by'), ('event_bills', 'title'), ('potluck_items', 'shopper_id'),
       ('potluck_contributions', 'is_personal'), ('potluck_contributions', 'personal_amount'), ('potluck_contributions', 'bill_id'))`)).rows.map((r) => r.c);
  check('split bill columns exist (events, potluck_items, potluck_contributions, event_bills)', cols.length === 13, cols.join(', '));
  const [rls] = (await db.query(`select relrowsecurity on_ from pg_class where oid = 'public.event_bills'::regclass`)).rows;
  check('event_bills has RLS on', rls?.on_ === true);
  const fns = (await db.query(`select proname from pg_proc where proname in ('set_contribution_purchased', 'can_wish', 'receipt_member', 'receipt_host')`)).rows;
  check('split bill functions exist', fns.length === 4);
  const pols = (await db.query(`select policyname from pg_policies where policyname like 'receipts_%' or policyname like 'bills_%'`)).rows;
  check('receipts + bills policies exist', pols.length === 8, `(${pols.length})`);
}

// --- realtime: the event screen and Home listen to these; missing one means stale screens.
{
  const pub = (await db.query(`select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'
    and tablename in ('events', 'event_guests', 'potluck_items', 'potluck_contributions', 'event_bills')`)).rows;
  check('realtime publishes events, guests, potluck and bills', pub.length === 5, pub.map((r) => r.tablename).join(', '));
}

// --- split bill: shopping list, host ticks, bill, receipts ---------------------------
{
  const [sp] = await as(U.A, `insert into events (title, starts_at) values ('Split', now() + interval '2 days') returning id`);
  await as(U.A, `insert into event_guests (event_id, user_id, invited_by) values ($1, $2, $3)`, [sp.id, U.B, U.A]);
  const [food] = await as(U.A, `insert into potluck_items (event_id, name, category) values ($1, 'Food', 'food') returning id`, [sp.id]);
  const [drinks] = await as(U.A, `insert into potluck_items (event_id, name, category, mode) values ($1, 'Drinks', 'drinks', 'split_bill') returning id`, [sp.id]);
  check('guest cannot turn split bill on', (await as(U.B, `update events set split_bill_enabled = true where id = $1 returning 1`, [sp.id])).length === 0);
  await as(U.A, `update events set split_bill_enabled = true where id = $1`, [sp.id]);
  const [early] = await as(U.B, `insert into potluck_contributions (item_id, event_id, body) values ($1, $2, 'cola') returning id`, [drinks.id, sp.id]);
  check('an invited guest who has not answered yet can ask for something on a split list', !!early?.id);
  await expectError('but not write what they bring under a "bring" category',
    () => as(U.B, `insert into potluck_contributions (item_id, event_id, body) values ($1, $2, 'chips')`, [food.id, sp.id]), 'row-level security');
  await as(U.B, `select rsvp($1, 'going')`, [sp.id]);
  const [wish] = await as(U.B, `insert into potluck_contributions (item_id, event_id, body) values ($1, $2, 'tonic') returning id`, [drinks.id, sp.id]);
  check('a going guest adds to the shopping list', !!wish?.id);
  await expectError('a guest cannot add a line already ticked',
    () => as(U.B, `insert into potluck_contributions (item_id, event_id, body, is_purchased) values ($1, $2, 'x', true)`, [drinks.id, sp.id]), 'row-level security');
  await expectError('a guest cannot tick their own line',
    () => as(U.B, `update potluck_contributions set is_purchased = true where id = $1`, [wish.id]), 'permission denied');
  await expectError('a guest cannot tick via the RPC', () => as(U.B, 'select set_contribution_purchased($1, true)', [wish.id]), 'Only the host');
  await as(U.B, `update potluck_contributions set body = 'tonic water' where id = $1`, [wish.id]);
  check('a guest can still edit the text', (await as(U.A, 'select body from potluck_contributions where id = $1', [wish.id]))[0].body === 'tonic water');
  await as(U.A, 'select set_contribution_purchased($1, true)', [wish.id]);
  check('the host ticks it as bought', (await as(U.B, 'select is_purchased from potluck_contributions where id = $1', [wish.id]))[0].is_purchased === true);
  check('a stranger cannot see the list', (await as(U.D, 'select 1 from potluck_contributions where id = $1', [wish.id])).length === 0);
  await expectError('a stranger cannot add to it',
    () => as(U.D, `insert into potluck_contributions (item_id, event_id, body) values ($1, $2, 'rum')`, [drinks.id, sp.id]), 'row-level security');

  await expectError('a guest cannot create the bill',
    () => as(U.B, `insert into event_bills (event_id, total_amount) values ($1, 10)`, [sp.id]), 'row-level security');
  await as(U.A, `insert into event_bills (event_id, total_amount, split_count, receipt_path) values ($1, 182.00, 4, $2)`, [sp.id, `${sp.id}/r.jpg`]);
  check('guests read the bill', Number((await as(U.B, 'select total_amount from event_bills where event_id = $1', [sp.id]))[0]?.total_amount) === 182);
  check('a guest cannot change the total', (await as(U.B, `update event_bills set total_amount = 1 where event_id = $1 returning 1`, [sp.id])).length === 0);
  check('a stranger cannot read the bill', (await as(U.D, 'select 1 from event_bills where event_id = $1', [sp.id])).length === 0);
  await expectError('a receipt path must sit under the party',
    () => as(U.A, `update event_bills set receipt_path = 'elsewhere/r.jpg' where event_id = $1`, [sp.id]), 'check constraint');

  const [bucket] = (await db.query(`select public, file_size_limit from storage.buckets where id = 'receipts'`)).rows;
  check('the receipts bucket is private and capped at 2 MB', bucket?.public === false && Number(bucket.file_size_limit) === 2097152);
  await db.query(`grant select, insert, update, delete on storage.objects to authenticated`);
  await as(U.A, `insert into storage.objects (bucket_id, name) values ('receipts', $1)`, [`${sp.id}/r.jpg`]);
  await expectError('a guest cannot upload a receipt',
    () => as(U.B, `insert into storage.objects (bucket_id, name) values ('receipts', $1)`, [`${sp.id}/b.jpg`]), 'row-level security');
  check('a guest can open the receipt', (await as(U.B, `select 1 from storage.objects where bucket_id = 'receipts' and name = $1`, [`${sp.id}/r.jpg`])).length === 1);
  check('a stranger cannot', (await as(U.D, `select 1 from storage.objects where bucket_id = 'receipts' and name = $1`, [`${sp.id}/r.jpg`])).length === 0);
  check('a junk object name does not break the policy', (await as(U.B, `select 1 from storage.objects where bucket_id = 'receipts' and name = 'not-a-uuid/x'`)).length === 0);

  // Shopper per category: a going guest buys that list and ticks it.
  await db.query(`insert into event_guests (event_id, user_id, invited_by) values ($1, $2, $3)`, [sp.id, U.C, U.A]);
  await expectError('only someone going can be the shopper',
    () => as(U.A, `update potluck_items set shopper_id = $2 where id = $1`, [drinks.id, U.C]), 'must be going');
  check('a guest cannot appoint themselves', (await as(U.B, `update potluck_items set shopper_id = $2 where id = $1 returning 1`, [drinks.id, U.B])).length === 0);
  await as(U.A, `update potluck_items set shopper_id = $2 where id = $1`, [drinks.id, U.B]);
  await as(U.B, 'select set_contribution_purchased($1, false)', [wish.id]);
  check('the shopper unticks a line', (await as(U.A, 'select is_purchased from potluck_contributions where id = $1', [wish.id]))[0].is_purchased === false);
  await expectError('another guest still cannot tick', () => as(U.C, 'select set_contribution_purchased($1, true)', [wish.id]), 'Only the host');

  // Several receipts, each with whoever paid it.
  check('the first receipt was paid by the host', (await as(U.B, 'select paid_by from event_bills where event_id = $1', [sp.id]))[0]?.paid_by === U.A);
  const [b2] = await as(U.B, `insert into event_bills (event_id, title, paid_by, total_amount) values ($1, 'Benzinărie', $2, 120) returning id`, [sp.id, U.B]);
  check('the shopper adds a second receipt they paid', !!b2?.id);
  check('the party now has two receipts', (await as(U.C, 'select 1 from event_bills where event_id = $1', [sp.id])).length === 2);
  await expectError('a shopper cannot add a receipt paid by someone else',
    () => as(U.B, `insert into event_bills (event_id, paid_by, total_amount) values ($1, $2, 10)`, [sp.id, U.A]), 'row-level security');
  await expectError('whoever paid must be going',
    () => as(U.A, `insert into event_bills (event_id, paid_by, total_amount) values ($1, $2, 10)`, [sp.id, U.C]), 'must be going');
  await expectError('a total is required',
    () => as(U.A, `insert into event_bills (event_id, total_amount) values ($1, null)`, [sp.id]), 'null value');
  check('a guest who did not pay cannot edit it', (await as(U.C, `update event_bills set total_amount = 1 where id = $1 returning 1`, [b2.id])).length === 0);
  check('the payer edits it', (await as(U.B, `update event_bills set total_amount = 125 where id = $1 returning 1`, [b2.id])).length === 1);
  check('the host edits any receipt', (await as(U.A, `update event_bills set title = 'OMV' where id = $1 returning 1`, [b2.id])).length === 1);
  await as(U.B, `insert into storage.objects (bucket_id, name) values ('receipts', $1)`, [`${sp.id}/s.jpg`]);
  check('the shopper uploads a receipt photo', (await as(U.A, `select 1 from storage.objects where bucket_id = 'receipts' and name = $1`, [`${sp.id}/s.jpg`])).length === 1);

  // Personal lines: only the person who asked pays; private to them, the host, the shopper and the payer.
  await as(U.C, `select rsvp($1, 'going')`, [sp.id]);
  await db.query(`insert into event_guests (event_id, user_id, invited_by, status) values ($1, $2, $3, 'going')`, [sp.id, U.D, U.A]);
  const [cig] = await as(U.C, `insert into potluck_contributions (item_id, event_id, body, is_personal) values ($1, $2, 'cigarettes', true) returning id`, [drinks.id, sp.id]);
  await expectError('a personal line cannot arrive priced',
    () => as(U.C, `insert into potluck_contributions (item_id, event_id, body, is_personal, personal_amount) values ($1, $2, 'x', true, 1)`, [drinks.id, sp.id]), 'row-level security');
  await expectError('the owner cannot price it', () => as(U.C, 'update potluck_contributions set personal_amount = 1 where id = $1', [cig.id]), 'permission denied');
  await expectError('nor through the RPC', () => as(U.C, 'select set_contribution_price($1, $2, 30)', [cig.id, b2.id]), 'Only the host');
  await expectError('a shared line has no price of its own', () => as(U.B, 'select set_contribution_price($1, $2, 3)', [wish.id, b2.id]), 'Only personal');
  await as(U.B, 'select set_contribution_price($1, $2, 30)', [cig.id, b2.id]);
  const [priced] = await as(U.A, 'select personal_amount, bill_id from potluck_contributions where id = $1', [cig.id]);
  check('the shopper prices it on their receipt', Number(priced?.personal_amount) === 30 && priced.bill_id === b2.id);
  check('the owner sees their personal line', (await as(U.C, 'select 1 from potluck_contributions where id = $1', [cig.id])).length === 1);
  check('the shopper sees it', (await as(U.B, 'select 1 from potluck_contributions where id = $1', [cig.id])).length === 1);
  check('another guest does not', (await as(U.D, 'select 1 from potluck_contributions where id = $1', [cig.id])).length === 0);
  const [tot] = await as(U.D, 'select personal_total from bill_personal_totals($1) where bill_id = $2', [sp.id, b2.id]);
  check('…but gets the receipt’s personal sum, to work out the shared part', Number(tot?.personal_total) === 30);
  check('someone else cannot flip it to shared', (await as(U.D, 'update potluck_contributions set is_personal = false where id = $1 returning 1', [cig.id])).length === 0);
  await as(U.B, 'delete from event_bills where id = $1', [b2.id]);
  check('deleting a receipt unlinks its lines', (await as(U.A, 'select bill_id from potluck_contributions where id = $1', [cig.id]))[0].bill_id === null);
  const [other] = await as(U.A, `insert into events (title, starts_at) values ('Other', now() + interval '1 day') returning id`);
  await as(U.A, `update events set split_bill_enabled = true where id = $1`, [other.id]);
  const [oc] = await as(U.A, `insert into potluck_items (event_id, name, category, mode) values ($1, 'Other', 'other', 'split_bill') returning id`, [other.id]);
  const [ol] = await as(U.A, `insert into potluck_contributions (item_id, event_id, body, is_personal) values ($1, $2, 'gum', true) returning id`, [oc.id, other.id]);
  const [ob] = await as(U.A, `insert into event_bills (event_id, total_amount) values ($1, 50) returning id`, [other.id]);
  await as(U.A, 'select set_contribution_price($1, $2, 5)', [ol.id, ob.id]);
  check('the host gets the receipt sums', (await as(U.A, 'select * from bill_personal_totals($1)', [other.id])).length === 1);
  check('a stranger gets none', (await as(U.B, 'select * from bill_personal_totals($1)', [other.id])).length === 0);
}

// --- cancelling a party --------------------------------------------------------------------
{
  const [cx] = await as(U.A, `insert into events (title, starts_at, visibility, lat, lng, place_name, area)
    values ('Cancel me', now() + interval '1 day', 'public', 44.44, 26.10, 'Spot', 'Centru') returning id`);
  await as(U.A, `insert into event_guests (event_id, user_id, invited_by) values ($1, $2, $3)`, [cx.id, U.B, U.A]);
  await expectError('a guest cannot cancel the party', () => as(U.B, 'select cancel_event($1)', [cx.id]), 'Only the host');
  await expectError('a stranger cannot either', () => as(U.D, 'select cancel_event($1)', [cx.id]), 'Only the host');
  const [{ n }] = await as(U.A, `select cancel_event($1, '  venue flooded  ') n`, [cx.id]);
  check('the host cancels; every guest (not the host) is told', n === 1);
  const [row] = await as(U.B, 'select canceled_at, cancel_reason, visibility from events where id = $1', [cx.id]);
  check('the party stays, marked cancelled, with the trimmed reason', !!row?.canceled_at && row.cancel_reason === 'venue flooded');
  check('it leaves Discover', row.visibility === 'private');
  const [note] = await as(U.B, `select data from notifications where kind = 'event_canceled' and event_id = $1`, [cx.id]);
  check('the guest gets a notice with title and reason', note?.data.title === 'Cancel me' && note.data.reason === 'venue flooded');
  check('cancelling twice tells nobody again', (await as(U.A, 'select cancel_event($1) n', [cx.id]))[0].n === 0);
  await expectError('nobody can answer a cancelled party', () => as(U.B, `select rsvp($1, 'going')`, [cx.id]), 'canceled');
  const [cy] = await as(U.A, `insert into events (title, starts_at) values ('No reason', now() + interval '1 day') returning id`);
  await as(U.A, `select cancel_event($1, '   ')`, [cy.id]);
  check('a blank reason is stored as none', (await as(U.A, 'select cancel_reason from events where id = $1', [cy.id]))[0].cancel_reason === null);

  // Deleting for good
  const [live] = await as(U.A, `insert into events (title, starts_at) values ('Still on', now() + interval '1 day') returning id`);
  await expectError('a party that is still on cannot be deleted (cancel first)', () => as(U.A, 'select delete_event($1)', [live.id]), 'Cancel the party first');
  await expectError('a guest cannot delete it', () => as(U.B, 'select delete_event($1)', [cx.id]), 'Only the host');
  await as(U.A, 'select delete_event($1)', [cx.id]);
  check('the host deletes the cancelled party', (await db.query('select 1 from events where id = $1', [cx.id])).rows.length === 0);
  const kept = (await as(U.B, `select event_id, data from notifications where kind = 'event_canceled' and data->>'title' = 'Cancel me'`))[0];
  check('the guest keeps the cancellation notice (unlinked, title + reason kept)', kept && kept.event_id === null && kept.data.reason === 'venue flooded');

  // A guest takes a cancelled party off their list (leaves it)
  const [cz] = await as(U.A, `insert into events (title, starts_at) values ('Drop me', now() + interval '1 day') returning id`);
  await as(U.A, `insert into event_guests (event_id, user_id, invited_by) values ($1, $2, $3)`, [cz.id, U.B, U.A]);
  await as(U.A, 'select cancel_event($1)', [cz.id]);
  await as(U.B, 'delete from event_guests where event_id = $1 and user_id = $2', [cz.id, U.B]);
  check('a guest removes a cancelled party from their list', (await as(U.B, 'select 1 from events where id = $1', [cz.id])).length === 0);
}

// --- verified organizers & official events ---------------------------------------------
{
  await as(U.C, 'update profiles set is_verified_organizer = true where id = $1', [U.C]);
  check('a user cannot verify themselves', (await db.query('select is_verified_organizer v from profiles where id = $1', [U.C])).rows[0].v === false);
  await db.query(`insert into auth.users values ('00000000-0000-0000-0000-0000000000e1')`);
  await as('00000000-0000-0000-0000-0000000000e1', `insert into profiles (id, username, display_name, is_verified_organizer)
    values ('00000000-0000-0000-0000-0000000000e1', 'sneaky', 'Sneaky', true)`);
  check('…not even when creating the profile', (await db.query(`select is_verified_organizer v from profiles where username = 'sneaky'`)).rows[0].v === false);
  await expectError('an unverified user cannot post an official event',
    () => as(U.D, `insert into events (title, starts_at, visibility, event_kind) values ('Fake fest', now() + interval '2 days', 'public', 'official_event')`),
    'Only verified organizers');
  const [plain] = await as(U.D, `insert into events (title, starts_at, visibility) values ('Plain', now() + interval '2 days', 'public') returning id`);
  await expectError('…nor feature their party', () => as(U.D, 'update events set is_featured = true where id = $1', [plain.id]), 'Only verified organizers');
  await expectError('…nor turn it into an official event', () => as(U.D, `update events set event_kind = 'official_event' where id = $1`, [plain.id]), 'Only verified organizers');

  // The admin (SQL Editor) verifies C.
  await db.exec('reset role;');
  await db.query('update profiles set is_verified_organizer = true where id = $1', [U.C]);
  check('the admin can verify an organizer', (await db.query('select is_verified_organizer v from profiles where id = $1', [U.C])).rows[0].v === true);
  await as(U.C, `update profiles set display_name = 'Club C' where id = $1`, [U.C]);
  check('editing their profile keeps the badge', (await db.query('select is_verified_organizer v from profiles where id = $1', [U.C])).rows[0].v === true);

  const [off] = await as(U.C, `insert into events (title, starts_at, visibility, event_kind, ticket_url, ticket_price, lat, lng, place_name, area,
      music_requests_enabled, split_bill_enabled)
    values ('Nostalgia Night', now() + interval '3 days', 'public', 'official_event', 'https://tickets.example.com/n', 60, 44.43, 26.1, 'Club', 'Centru', false, false)
    returning id`);
  check('a verified organizer posts an official event', !!off?.id);
  await expectError('the ticket link must be a web address',
    () => as(U.C, `update events set ticket_url = 'javascript:alert(1)' where id = $1`, [off.id]), 'events_ticket_url_check');
  await as(U.C, 'update events set is_featured = true where id = $1', [off.id]);
  const rec = await as(U.D, `select id, ticket_url from events where visibility = 'public' and canceled_at is null
    and (is_featured or event_kind = 'official_event') order by is_featured desc, starts_at`);
  check('any signed-in user sees it under Recommended, with the ticket link', rec.length === 1 && rec[0].id === off.id && rec[0].ticket_url.startsWith('https://'));
  check('…but not its guest list', (await as(U.D, 'select 1 from event_guests where event_id = $1', [off.id])).length === 0);
  check('a stranger cannot edit it', (await as(U.D, `update events set title = 'x' where id = $1 returning 1`, [off.id])).length === 0);
  check('the plain public party stays off Recommended', !rec.some((r) => r.id === plain.id));
  const [priv] = await as(U.C, `insert into events (title, starts_at, event_kind) values ('Private gig', now() + interval '3 days', 'official_event') returning id`);
  check('a private official event stays private', (await as(U.D, 'select 1 from events where id = $1', [priv.id])).length === 0);
  await as(U.C, 'select cancel_event($1)', [off.id]);
  check('a cancelled official event leaves Recommended', (await as(U.D, 'select 1 from events where id = $1', [off.id])).length === 0);
}

// --- "X is going out" notices for friends -------------------------------------------------
{
  const friendOut = async (user, outingId) =>
    (await as(user, `select data from notifications where kind = 'friend_out' and outing_id = $1`, [outingId]));
  const [fo] = await as(U.A,
    `select create_outing('Club Y', 44.43, 26.10, now() + interval '3 hours', 'friends') id`);
  const [noteB] = await friendOut(U.B, fo.id);
  check('a friend is told when I go out (for friends)', noteB?.data.venue === 'Club Y' && !!noteB.data.starts_at);
  check('a stranger is not', (await friendOut(U.D, fo.id)).length === 0);
  check('I am not told about my own night out', (await friendOut(U.A, fo.id)).length === 0);
  const [nb] = await as(U.A, `select create_outing(null, 44.43, 26.10, now() + interval '3 hours', 'nearby') id`);
  check('a "nearby" night out tells friends too (no venue yet)', (await friendOut(U.B, nb.id))[0]?.data.venue === null);
  const [sp] = await as(U.A,
    `select create_outing('Club Z', 44.43, 26.10, now() + interval '3 hours', 'specific', p_audience => $1::uuid[]) id`, [[U.B]]);
  check('a hand-picked night out keeps its own invite (no double notice)',
    (await friendOut(U.B, sp.id)).length === 0
      && (await as(U.B, `select 1 from notifications where kind = 'outing_invite' and outing_id = $1`, [sp.id])).length === 1);
}

// --- currency and county --------------------------------------------------------------------
{
  // Vama Veche: ~60 km from the middle of Constanța county, past the 50 km circle.
  const [vv] = await as(U.A, `insert into events (title, starts_at, visibility, lat, lng, place_name, area, county, currency, ticket_price)
    values ('Beach fest', now() + interval '2 days', 'public', 43.75, 28.57, 'Beach', 'Vama Veche', 'Constanța', 'EUR', 70) returning id`);
  check('an event gets RON by default', (await as(U.A, `insert into events (title, starts_at) values ('Lei', now() + interval '1 day') returning currency`))[0].currency === 'RON');
  await expectError('only RON / EUR / USD / GBP', () => as(U.A, `update events set currency = 'BTC' where id = $1`, [vv.id]), 'events_currency_check');
  const far = await as(U.D, `select id from discover_events(44.25, 28.45, 50000) where id = $1`, [vv.id]);
  check('without the county, a far corner of the county is out of reach', far.length === 0);
  const [hit] = await as(U.D, `select county, currency, ticket_price from discover_events(44.25, 28.45, 50000, 'Constanța') where id = $1`, [vv.id]);
  check('with the county, Discover finds it, with county and currency', hit?.county === 'Constanța' && hit.currency === 'EUR' && Number(hit.ticket_price) === 70);
  const [old] = await as(U.A, `insert into events (title, starts_at, visibility, lat, lng, place_name, area)
    values ('Old party', now() + interval '2 days', 'public', 44.2, 28.63, 'Spot', 'Constanța') returning id`);
  check('an older event without a county still shows by distance',
    (await as(U.D, `select 1 from discover_events(44.25, 28.45, 50000, 'Constanța') where id = $1`, [old.id])).length === 1);
  check('the preview carries the currency', (await as(U.D, 'select currency from public_event_preview($1)', [vv.id]))[0]?.currency === 'EUR');
}

// --- multi-day events -------------------------------------------------------------------------
{
  const [fest] = await as(U.A, `insert into events (title, starts_at, ends_at, visibility, lat, lng, place_name, county)
    values ('Weekend fest', now() - interval '2 days', now() + interval '1 day', 'public', 44.2, 28.63, 'Beach', 'Constanța') returning id`);
  const [row] = await as(U.D, `select ends_at from discover_events(44.25, 28.45, 50000, 'Constanța') where id = $1`, [fest.id]);
  check('a festival that started 2 days ago is still on Discover until it ends, with its end date', !!row?.ends_at);
  check('…and its preview opens', (await as(U.D, 'select ends_at from public_event_preview($1)', [fest.id])).length === 1);
  const [done] = await as(U.A, `insert into events (title, starts_at, visibility, lat, lng, place_name, county)
    values ('Last night', now() - interval '4 hours', 'public', 44.2, 28.63, 'Bar', 'Constanța') returning id`);
  check('a one-night party still leaves 3 hours after it starts',
    (await as(U.D, `select 1 from discover_events(44.25, 28.45, 50000, 'Constanța') where id = $1`, [done.id])).length === 0);
  await expectError('the end must come after the start',
    () => as(U.A, `update events set ends_at = starts_at - interval '1 hour' where id = $1`, [fest.id]), 'check');
}

// --- co-hosts -----------------------------------------------------------------------------------
{
  // A and B are no longer friends (unfriended in the groups block); invite B through the code.
  const [p] = await as(U.A, `insert into events (title, starts_at) values ('Revelion', now() + interval '3 days') returning id, invite_code`);
  await as(U.B, 'select join_event_by_code($1)', [p.invite_code]);
  await as(U.D, 'select join_event_by_code($1)', [p.invite_code]);
  await as(U.B, `select rsvp($1, 'going')`, [p.id]); // a receipt's payer must be going
  await expectError('a guest cannot make themselves co-host',
    () => as(U.B, 'insert into event_cohosts (event_id, user_id) values ($1, $2)', [p.id, U.B]), 'row-level security');
  await expectError('someone not on the list cannot be co-host',
    () => as(U.A, 'insert into event_cohosts (event_id, user_id) values ($1, $2)', [p.id, U.C]), 'must be on the guest list');
  await as(U.A, 'insert into event_cohosts (event_id, user_id) values ($1, $2)', [p.id, U.B]);
  check('the host makes a guest co-host', (await as(U.D, 'select user_id from event_cohosts where event_id = $1', [p.id]))[0]?.user_id === U.B);
  check('the co-host edits the party', (await as(U.B, `update events set title = 'Revelion 2027' where id = $1 returning 1`, [p.id])).length === 1);
  const [coCat] = await as(U.B, `insert into potluck_items (event_id, name, category) values ($1, 'Drinks', 'drinks') returning id`, [p.id]);
  check('…adds a "who brings what" category', !!coCat?.id);
  check('a guest cannot delete a category (0 rows)',
    (await as(U.D, 'delete from potluck_items where id = $1 returning id', [coCat.id])).length === 0);
  check('…the co-host deletes a category',
    (await as(U.B, 'delete from potluck_items where id = $1 returning id', [coCat.id])).length === 1);
  const [hostCat] = await as(U.A, `insert into potluck_items (event_id, name, category) values ($1, 'Music', 'other') returning id`, [p.id]);
  check('…the host deletes a category',
    (await as(U.A, 'delete from potluck_items where id = $1 returning id', [hostCat.id])).length === 1);
  check('…adds a receipt', (await as(U.B, `insert into event_bills (event_id, total_amount) values ($1, 120) returning id`, [p.id])).length === 1);
  check('…gets a new invite link', !!(await as(U.B, 'select regenerate_invite_code($1) c', [p.id]))[0].c);
  check('…removes a guest', (await as(U.B, 'delete from event_guests where event_id = $1 and user_id = $2 returning 1', [p.id, U.D])).length === 1);
  check('…but never the host', (await as(U.B, 'delete from event_guests where event_id = $1 and user_id = $2 returning 1', [p.id, U.A])).length === 0);
  check('the co-host cannot delete the party', (await as(U.B, 'delete from events where id = $1 returning 1', [p.id])).length === 0);
  await expectError('…nor take it over', () => as(U.B, 'update events set host_id = $2 where id = $1', [p.id, U.B]), 'Only the host');
  await expectError('…nor name other co-hosts',
    () => as(U.B, 'insert into event_cohosts (event_id, user_id) values ($1, $2)', [p.id, U.B]), 'row-level security');
  await as(U.B, `select rsvp($1, 'declined')`, [p.id]);
  check('saying no ends co-hosting', (await as(U.A, 'select 1 from event_cohosts where event_id = $1', [p.id])).length === 0);
  check('…and the edit rights with it', (await as(U.B, `update events set title = 'x' where id = $1 returning 1`, [p.id])).length === 0);

  // Official events: never co-hosts. C is the verified organizer from the block above.
  const [off] = await as(U.C, `insert into events (title, starts_at, visibility, event_kind, lat, lng, place_name)
    values ('Club night', now() + interval '3 days', 'public', 'official_event', 44.43, 26.1, 'Club') returning id`);
  await as(U.D, 'select join_public_event($1)', [off.id]);
  await expectError('no co-host on an official event',
    () => as(U.C, 'insert into event_cohosts (event_id, user_id) values ($1, $2)', [off.id, U.D]), 'only for parties');
}

// --- guest join (anonymous sign-in) ------------------------------------------------------------
{
  const G = '00000000-0000-0000-0000-00000000f0a1';
  const G2 = '00000000-0000-0000-0000-00000000f0a2';
  for (const id of [G, G2]) await db.query('insert into auth.users (id, is_anonymous) values ($1, true)', [id]);
  const [party] = await as(U.A, `insert into events (title, starts_at, address, area) values ('Guest night', now() + interval '2 days', 'Str. Secreta 1', 'Floreasca') returning id, invite_code`);
  const [other] = await as(U.A, `insert into events (title, starts_at) values ('Other party', now() + interval '2 days') returning id, invite_code`);
  check('new invite codes are 8 unambiguous characters', /^[a-hjkmnp-z2-9]{8}$/.test(party.invite_code), party.invite_code);

  const asAnon = async (sql, params = []) => {
    await db.exec(`reset role; set request.jwt.claim.sub = ''; set role anon;`);
    try {
      return (await db.query(sql, params)).rows;
    } finally {
      await db.exec('reset role;');
    }
  };
  const anonPreview = await asAnon('select * from get_event_by_invite_code($1)', [party.invite_code.toUpperCase()]);
  check('signed out: invite preview works (any case)',
    anonPreview.length === 1 && anonPreview[0].allow_guests === true && anonPreview[0].area === 'Floreasca' && anonPreview[0].is_member === false);
  check('…without the address', !('address' in anonPreview[0]));
  check('signed out: no direct reads', (await asAnon('select id from events')).length === 0 && (await asAnon('select 1 from event_guests')).length === 0);

  await expectError('guest name is 2–30 characters', () => as(G, 'select join_as_guest($1, $2)', [party.invite_code, ' x ']), '2 to 30');
  await expectError('an account cannot use the guest join', () => as(U.C, 'select join_as_guest($1, $2)', [party.invite_code, 'Cee']), 'already have an account');
  const [{ join_as_guest: joined }] = await as(G, 'select join_as_guest($1, $2)', [party.invite_code, '  Andrei   Pop ']);
  check('guest joins through the link', joined === party.id);
  const [gp] = await as(G, 'select username, display_name from profiles where id = $1', [G]);
  check('guest profile made from the name', gp?.display_name === 'Andrei Pop' && gp.username.startsWith('guest_'));
  check('host sees the guest badge flag', (await as(U.A, 'select is_guest from profiles where id = $1', [G]))[0]?.is_guest === true);
  await as(G, 'update profiles set is_guest = false where id = $1', [G]);
  check('a guest cannot clear the flag by hand', (await as(U.A, 'select is_guest from profiles where id = $1', [G]))[0]?.is_guest === true);
  check('guest is going', (await as(G, 'select status from event_guests where event_id = $1 and user_id = $2', [party.id, G]))[0]?.status === 'going');
  check('guest sees the party, address included', (await as(G, 'select address from events where id = $1', [party.id]))[0]?.address === 'Str. Secreta 1');
  check('guest sees the list', (await as(G, 'select user_id from event_guests where event_id = $1', [party.id])).length === 2);
  check('guest shares a music link',
    (await as(G, `insert into event_tracks (event_id, url, platform) values ($1, 'https://open.spotify.com/track/abc', 'spotify') returning id`, [party.id])).length === 1);
  check('guest removes their own link', (await as(G, 'delete from event_tracks where event_id = $1 returning id', [party.id])).length === 1);
  check('host sees the guest', (await as(U.A, 'select 1 from profiles where id = $1', [G])).length === 1);

  check('guest cannot see a party they have no link to', (await as(G, 'select id from events where id = $1', [other.id])).length === 0);
  check('guest cannot browse Discover', (await as(G, 'select * from discover_events(44.43, 26.1, 50000)')).length === 0);
  check('guest cannot search people', (await as(G, `select * from search_profiles('user_c')`)).length === 0);
  check('guest cannot see outings', (await as(G, 'select id from outings')).length === 0);
  await expectError('guest cannot create a party',
    () => as(G, `insert into events (title, starts_at) values ('Mine', now() + interval '1 day')`), 'Create an account');
  await expectError('guest cannot befriend', () => as(G, 'select send_friend_request($1)', [U.A]), 'Create an account');
  await expectError('nobody can befriend a guest', () => as(U.A, 'select send_friend_request($1)', [G]), 'Create an account');
  await expectError('guest cannot be co-host',
    () => as(U.A, 'insert into event_cohosts (event_id, user_id) values ($1, $2)', [party.id, G]), 'account to co-host');
  await expectError('guest cannot be handed the party',
    () => as(U.A, 'update events set host_id = $2 where id = $1', [party.id, G]), 'account to host');
  check('guest cannot edit the party', (await as(G, `update events set title = 'x' where id = $1 returning 1`, [party.id])).length === 0);

  await as(U.A, 'update events set allow_guests = false where id = $1', [other.id]);
  await expectError('guest access off: a new guest is refused',
    () => as(G2, 'select join_as_guest($1, $2)', [other.invite_code, 'Maria']), 'Guest access is off');
  await expectError('guest access off: an existing guest is refused too',
    () => as(G, 'select join_event_by_code($1)', [other.invite_code]), 'Guest access is off');
  check('guest access off: the preview says so',
    (await asAnon('select allow_guests from get_event_by_invite_code($1)', [other.invite_code]))[0]?.allow_guests === false);
  await as(U.A, 'update events set allow_guests = true where id = $1', [other.id]);
  check('a guest joins another party by link without retyping a name',
    (await as(G, 'select join_event_by_code($1) j', [other.invite_code]))[0].j === other.id);

  // Upgrade: same id, no longer a guest; what they added stays theirs.
  await db.query('update auth.users set is_anonymous = false where id = $1', [G]);
  check('after linking an account they can create parties',
    (await as(G, `insert into events (title, starts_at) values ('Mine now', now() + interval '1 day') returning id`)).length === 1);
  check('…lose the guest badge', (await as(U.A, 'select is_guest from profiles where id = $1', [G]))[0]?.is_guest === false);
  check('…and are still on the list',
    (await as(G, 'select status from event_guests where event_id = $1 and user_id = $2', [party.id, G]))[0]?.status === 'going');
}

console.log(failures ? `\n${failures} FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
