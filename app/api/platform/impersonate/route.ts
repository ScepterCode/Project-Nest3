import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requirePlatformAdmin } from '@/lib/platform/server';
import {
  IMPERSONATABLE_ROLES,
  bannerCookie,
  stashCookie,
  type Banner,
  type Stash,
} from '@/lib/platform/impersonation';

const ROLE_LABELS: Record<string, string> = {
  teacher: 'Tutor',
  institution_admin: 'School admin',
};

/**
 * Start "sign in as": a platform admin (with two-factor) switches this
 * browser to a school admin's or tutor's account. Their own session is kept
 * in an httpOnly cookie for the way back (stop/route.ts). Recorded in the
 * platform activity log.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const auth = await requirePlatformAdmin(supabase);
  if (!auth.ok) return auth.response;

  let userId: string;
  try {
    ({ userId } = (await request.json()) as { userId: string });
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }
  if (!userId || userId === auth.userId) {
    return NextResponse.json(
      { error: 'Choose someone else to sign in as' },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from('users')
    .select('role, first_name, last_name, email')
    .eq('id', userId)
    .maybeSingle();
  if (!profile) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }
  if (
    !(IMPERSONATABLE_ROLES as readonly string[]).includes(profile.role ?? '')
  ) {
    return NextResponse.json(
      { error: 'You can only sign in as school admins and tutors' },
      { status: 403 }
    );
  }

  const {
    data: { session: own },
  } = await supabase.auth.getSession();
  if (!own?.refresh_token) {
    return NextResponse.json({ error: 'Sign in again first' }, { status: 401 });
  }

  const { data: target } = await admin.auth.admin.getUserById(userId);
  if (!target.user?.email) {
    return NextResponse.json(
      { error: 'This account has no email address to sign in with' },
      { status: 400 }
    );
  }

  // A one-time sign-in token for them (nothing is emailed), redeemed here
  // on the server, so the token never reaches the browser.
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email: target.user.email,
  });
  if (linkError || !link.properties?.hashed_token) {
    return NextResponse.json(
      { error: linkError?.message ?? 'Could not sign in as them' },
      { status: 502 }
    );
  }
  const redeemer = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  );
  const { data: verified, error: verifyError } = await redeemer.auth.verifyOtp({
    type: 'magiclink',
    token_hash: link.properties.hashed_token,
  });
  if (verifyError || !verified.session) {
    return NextResponse.json(
      {
        error:
          verifyError?.message ??
          'Could not sign in as them (is their account disabled?)',
      },
      { status: 502 }
    );
  }

  // Switch this browser's session cookies to theirs.
  const { error: switchError } = await supabase.auth.setSession({
    access_token: verified.session.access_token,
    refresh_token: verified.session.refresh_token,
  });
  if (switchError) {
    return NextResponse.json({ error: switchError.message }, { status: 502 });
  }

  const name =
    [profile.first_name, profile.last_name].filter(Boolean).join(' ') ||
    profile.email ||
    target.user.email;
  const stash: Stash = {
    admin: auth.userId,
    rt: own.refresh_token,
    target: userId,
  };
  const banner: Banner = {
    name,
    role: ROLE_LABELS[profile.role] ?? profile.role,
  };
  const store = await cookies();
  store.set(stashCookie(JSON.stringify(stash)));
  store.set(bannerCookie(encodeURIComponent(JSON.stringify(banner))));

  const { error: logError } = await admin.rpc('platform_record_action', {
    p_actor: auth.userId,
    p_action: 'impersonation_started',
    p_target_type: 'user',
    p_target_id: userId,
    p_details: { name, role: profile.role },
  });
  if (logError) console.error('Could not record platform action:', logError);

  return NextResponse.json({ ok: true });
}
