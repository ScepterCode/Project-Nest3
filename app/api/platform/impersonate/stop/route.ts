import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  STASH_COOKIE,
  bannerCookie,
  stashCookie,
  type Stash,
} from '@/lib/platform/impersonation';

/**
 * End "sign in as" (see ../route.ts).
 *
 * - `{}`: sign out of the account being used and resume the platform
 *   admin's own session from the stashed refresh token.
 * - `{ discard: true }`: on sign-out, revoke the stashed session too, so
 *   nobody else at this computer can resume it.
 *
 * Holding the stash cookie is what authorizes this; the resumed session must
 * still belong to a platform admin.
 */
export async function POST(request: NextRequest) {
  let discard = false;
  try {
    ({ discard = false } = (await request.json()) as { discard?: boolean });
  } catch {
    // An empty body means "return to my account".
  }

  const store = await cookies();
  const raw = store.get(STASH_COOKIE)?.value;
  // Whatever happens next, the way back is used up.
  store.set(stashCookie('', 0));
  store.set(bannerCookie('', 0));

  let stash: Stash | null = null;
  try {
    stash = raw ? (JSON.parse(raw) as Stash) : null;
  } catch {
    stash = null;
  }

  if (discard) {
    if (stash) {
      const throwaway = createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } }
      );
      const { data } = await throwaway.auth.refreshSession({
        refresh_token: stash.rt,
      });
      if (data.session) await throwaway.auth.signOut({ scope: 'local' });
    }
    return NextResponse.json({ ok: true });
  }

  if (!stash) {
    return NextResponse.json(
      { error: "You're not signed in as someone else", signedOut: false },
      { status: 400 }
    );
  }

  const supabase = await createClient();
  // Leave their account: revokes the session made for this visit.
  await supabase.auth.signOut({ scope: 'local' });

  const { data, error } = await supabase.auth.refreshSession({
    refresh_token: stash.rt,
  });
  if (error || !data.user || data.user.id !== stash.admin) {
    await supabase.auth.signOut({ scope: 'local' });
    return NextResponse.json(
      {
        error: 'Your own session has expired. Sign in again.',
        signedOut: true,
      },
      { status: 401 }
    );
  }

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from('users')
    .select('role')
    .eq('id', data.user.id)
    .maybeSingle();
  if (profile?.role !== 'system_admin') {
    await supabase.auth.signOut({ scope: 'local' });
    return NextResponse.json(
      { error: 'Sign in again.', signedOut: true },
      { status: 403 }
    );
  }

  const { error: logError } = await admin.rpc('platform_record_action', {
    p_actor: stash.admin,
    p_action: 'impersonation_ended',
    p_target_type: 'user',
    p_target_id: stash.target,
    p_details: {},
  });
  if (logError) console.error('Could not record platform action:', logError);

  return NextResponse.json({ ok: true });
}
