/**
 * Coming back to the tab (after a phone's file picker, or another app) makes
 * Supabase announce SIGNED_IN again for the same person. The dashboard must
 * not reload the page for that: it threw away the file a learner had just
 * chosen, and anything typed.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from '@/contexts/auth-context';
import { useUserRole } from '@/lib/hooks/useUserRole';

type Listener = (event: string, session: unknown) => void;
let announce: Listener = () => undefined;
const person = () => ({ id: 'learner-1', email: 'l@x.test' });

jest.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: person() }, error: null }),
      onAuthStateChange: (listener: Listener) => {
        announce = listener;
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({
            data: {
              id: 'learner-1',
              role: 'student',
              onboarding_completed: true,
            },
            error: null,
          }),
        }),
      }),
    }),
  }),
}));

const mounted = jest.fn();
function Page() {
  useEffect(() => {
    mounted();
  }, []);
  return <input aria-label="work" />;
}
/** Like app/dashboard/layout.tsx: a spinner instead of the page while loading. */
function Layout() {
  const { loading } = useAuth();
  const { loading: roleLoading, roleData } = useUserRole();
  if (loading || roleLoading || !roleData) return <p>Loading</p>;
  return <Page />;
}

it.each(['SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED'])(
  'keeps the page when %s is announced again for the same person',
  async event => {
    mounted.mockClear();
    render(
      <AuthProvider>
        <Layout />
      </AuthProvider>
    );
    const input = (await screen.findByLabelText('work')) as HTMLInputElement;
    await act(async () => {
      await new Promise(r => setTimeout(r, 20));
    });
    const before = mounted.mock.calls.length;
    input.value = 'my work';

    await act(async () => {
      announce(event, { user: person() });
      await new Promise(r => setTimeout(r, 20));
    });

    await waitFor(() => screen.getByLabelText('work'));
    expect(mounted).toHaveBeenCalledTimes(before);
    expect((screen.getByLabelText('work') as HTMLInputElement).value).toBe(
      'my work'
    );
  }
);
