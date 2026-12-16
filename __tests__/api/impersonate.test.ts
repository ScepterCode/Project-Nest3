/**
 * "Sign in as" (app/api/platform/impersonate): who can start it, whom it can
 * target, and that the way back only resumes a platform admin's session.
 */
import { NextRequest, NextResponse } from 'next/server';

const store = { get: jest.fn(), set: jest.fn(), getAll: jest.fn(() => []) };
jest.mock('next/headers', () => ({ cookies: jest.fn(async () => store) }));

const session = {
  getSession: jest.fn(),
  setSession: jest.fn(),
  signOut: jest.fn(),
  refreshSession: jest.fn(),
};
jest.mock('@/lib/supabase/server', () => ({
  createClient: jest.fn(async () => ({ auth: session })),
}));

const requirePlatformAdmin = jest.fn();
jest.mock('@/lib/platform/server', () => ({
  requirePlatformAdmin: (...a: unknown[]) => requirePlatformAdmin(...a),
}));

let profile: { role: string; [k: string]: unknown } | null;
const adminApi = {
  getUserById: jest.fn(),
  generateLink: jest.fn(),
};
const rpc = jest.fn(async () => ({ error: null }));
jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: profile }) }),
      }),
    }),
    auth: { admin: adminApi },
    rpc,
  }),
}));

const redeemer = {
  verifyOtp: jest.fn(),
  refreshSession: jest.fn(),
  signOut: jest.fn(),
};
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: redeemer }),
}));

import { POST as start } from '@/app/api/platform/impersonate/route';
import { POST as stop } from '@/app/api/platform/impersonate/stop/route';

const ADMIN = 'admin-1';
const TUTOR = 'tutor-1';
const req = (body?: unknown) =>
  new NextRequest('http://localhost/api/platform/impersonate', {
    method: 'POST',
    body: body === undefined ? null : JSON.stringify(body),
  });
const setCookie = (name: string) =>
  store.set.mock.calls.map(([c]) => c).find(c => c.name === name);

beforeEach(() => {
  jest.clearAllMocks();
  requirePlatformAdmin.mockResolvedValue({ ok: true, userId: ADMIN });
  profile = { role: 'teacher', first_name: 'Tia', last_name: 'Tutor' };
  session.getSession.mockResolvedValue({
    data: { session: { refresh_token: 'admin-rt' } },
  });
  session.setSession.mockResolvedValue({ error: null });
  adminApi.getUserById.mockResolvedValue({
    data: { user: { email: 'tia@school.test' } },
  });
  adminApi.generateLink.mockResolvedValue({
    data: { properties: { hashed_token: 'hash' } },
    error: null,
  });
  redeemer.verifyOtp.mockResolvedValue({
    data: { session: { access_token: 'at', refresh_token: 'tutor-rt' } },
    error: null,
  });
});

describe('start', () => {
  it('needs a platform admin with two-factor', async () => {
    requirePlatformAdmin.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'no' }, { status: 403 }),
    });
    const res = await start(req({ userId: TUTOR }));
    expect(res.status).toBe(403);
    expect(adminApi.generateLink).not.toHaveBeenCalled();
  });

  it.each(['student', 'system_admin', 'programme_viewer'])(
    'refuses %s accounts',
    async role => {
      profile = { role };
      const res = await start(req({ userId: TUTOR }));
      expect(res.status).toBe(403);
      expect(session.setSession).not.toHaveBeenCalled();
    }
  );

  it('refuses signing in as yourself', async () => {
    const res = await start(req({ userId: ADMIN }));
    expect(res.status).toBe(400);
  });

  it('switches to a tutor, keeps the way back, and records it', async () => {
    const res = await start(req({ userId: TUTOR }));
    expect(res.status).toBe(200);
    expect(adminApi.generateLink).toHaveBeenCalledWith({
      type: 'magiclink',
      email: 'tia@school.test',
    });
    expect(session.setSession).toHaveBeenCalledWith({
      access_token: 'at',
      refresh_token: 'tutor-rt',
    });

    const stash = setCookie('pn_impersonator');
    expect(stash).toMatchObject({
      httpOnly: true,
      sameSite: 'strict',
      path: '/api/platform/impersonate',
    });
    expect(JSON.parse(stash.value)).toEqual({
      admin: ADMIN,
      rt: 'admin-rt',
      target: TUTOR,
    });
    const banner = setCookie('pn_impersonating');
    expect(banner.httpOnly).toBe(false);
    expect(JSON.parse(decodeURIComponent(banner.value))).toEqual({
      name: 'Tia Tutor',
      role: 'Tutor',
    });

    expect(rpc).toHaveBeenCalledWith(
      'platform_record_action',
      expect.objectContaining({
        p_actor: ADMIN,
        p_action: 'impersonation_started',
        p_target_id: TUTOR,
      })
    );
  });

  it("doesn't switch when the sign-in token fails (e.g. disabled account)", async () => {
    redeemer.verifyOtp.mockResolvedValue({
      data: { session: null },
      error: { message: 'User is banned' },
    });
    const res = await start(req({ userId: TUTOR }));
    expect(res.status).toBe(502);
    expect(session.setSession).not.toHaveBeenCalled();
    expect(setCookie('pn_impersonator')).toBeUndefined();
  });
});

describe('stop', () => {
  const withStash = () =>
    store.get.mockReturnValue({
      value: JSON.stringify({ admin: ADMIN, rt: 'admin-rt', target: TUTOR }),
    });

  it('says so when not signed in as anyone', async () => {
    store.get.mockReturnValue(undefined);
    const res = await stop(req());
    expect(res.status).toBe(400);
    expect(session.refreshSession).not.toHaveBeenCalled();
  });

  it('returns to the platform admin and records it', async () => {
    withStash();
    profile = { role: 'system_admin' };
    session.refreshSession.mockResolvedValue({
      data: { user: { id: ADMIN } },
      error: null,
    });
    const res = await stop(req());
    expect(res.status).toBe(200);
    expect(session.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(session.refreshSession).toHaveBeenCalledWith({
      refresh_token: 'admin-rt',
    });
    expect(setCookie('pn_impersonator').maxAge).toBe(0);
    expect(setCookie('pn_impersonating').maxAge).toBe(0);
    expect(rpc).toHaveBeenCalledWith(
      'platform_record_action',
      expect.objectContaining({ p_action: 'impersonation_ended' })
    );
  });

  it("won't resume a session that isn't the platform admin's", async () => {
    withStash();
    session.refreshSession.mockResolvedValue({
      data: { user: { id: 'someone-else' } },
      error: null,
    });
    const res = await stop(req());
    expect(res.status).toBe(401);
    expect((await res.json()).signedOut).toBe(true);
  });

  it("won't resume an account that is no longer a platform admin", async () => {
    withStash();
    profile = { role: 'teacher' };
    session.refreshSession.mockResolvedValue({
      data: { user: { id: ADMIN } },
      error: null,
    });
    const res = await stop(req());
    expect(res.status).toBe(403);
  });

  it('on sign-out, revokes the saved session instead of resuming it', async () => {
    withStash();
    redeemer.refreshSession.mockResolvedValue({ data: { session: {} } });
    const res = await stop(req({ discard: true }));
    expect(res.status).toBe(200);
    expect(redeemer.refreshSession).toHaveBeenCalledWith({
      refresh_token: 'admin-rt',
    });
    expect(redeemer.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(session.refreshSession).not.toHaveBeenCalled();
  });
});
