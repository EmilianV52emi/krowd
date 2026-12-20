// Deletes the signed-in user's account and everything that belongs to it (Settings → Delete account).
// Database rows go with the auth user: every table cascades from auth.users → profiles.
// Photos in storage don't cascade, so they're removed here first.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Every bucket keeps a user's files under <uid>/.
const BUCKETS = ['avatars', 'covers', 'memories'];

// The app re-asks for the password (or an email code) right before deleting; a session that
// signed in longer ago than this is refused, so a phone left unlocked can't delete the account.
const REAUTH_SECONDS = 10 * 60;

/** Seconds since this token's newest sign-in (password, email code…), from its `amr` claim. */
function secondsSinceSignIn(authHeader: string): number {
  try {
    const b64 = authHeader.replace(/^Bearer /, '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), '=')));
    const newest = Math.max(...(claims.amr ?? []).map((a: { timestamp?: number }) => a.timestamp ?? 0));
    return Date.now() / 1000 - newest;
  } catch {
    return Infinity;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response('unauthorized', { status: 401, headers: cors });
  // getUser() above already checked the token's signature, so its claims can be trusted.
  if (secondsSinceSignIn(req.headers.get('Authorization') ?? '') > REAUTH_SECONDS) {
    return Response.json({ error: 'reauth_required' }, { status: 401, headers: cors });
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  try {
    for (const bucket of BUCKETS) {
      // list() pages at 1000; keep going until the folder is empty.
      for (;;) {
        const { data: files, error } = await admin.storage.from(bucket).list(user.id, { limit: 1000 });
        if (error) throw error;
        if (!files?.length) break;
        const { error: removeError } = await admin.storage.from(bucket).remove(files.map((f) => `${user.id}/${f.name}`));
        if (removeError) throw removeError;
        if (files.length < 1000) break;
      }
    }

    // A banner they gave a venue is gone with their files; the venue goes back to "no photo".
    await admin
      .from('venues')
      .update({ photo_url: null, photo_source: null, photo_credit: null, photo_by: null, checked_at: new Date(0).toISOString() })
      .eq('photo_by', user.id);

    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) throw error;
  } catch (e) {
    console.error('delete-account', user.id, (e as Error).message);
    return Response.json({ error: 'delete_failed', detail: (e as Error).message }, { status: 500, headers: cors });
  }

  return Response.json({ deleted: true }, { headers: cors });
});
