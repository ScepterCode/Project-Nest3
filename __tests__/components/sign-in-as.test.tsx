import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  TutorMetricsTable,
  toTutorMetrics,
} from '@/components/delivery/tutor-metrics-table';
import { SignInAsButton } from '@/components/platform/sign-in-as-button';

const confirmAction = jest.fn();
const toastError = jest.fn();
jest.mock('@/lib/toast', () => ({
  confirmAction: (...a: unknown[]) => confirmAction(...a),
  errorMessage: (e: Error) => e.message,
  toast: { error: (m: string) => toastError(m) },
}));

const tutor = toTutorMetrics({
  teacher_id: 'tutor-1',
  teacher_name: 'Tia Tutor',
  teacher_email: 'tia@school.test',
});
const button = () =>
  screen.getByRole('button', { name: 'Sign in as Tia Tutor' });

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn().mockResolvedValue({
    ok: false,
    status: 403,
    json: async () => ({ error: 'Enter your two-factor code first' }),
  }) as unknown as typeof fetch;
});

const renderWithAction = () =>
  render(
    <TutorMetricsTable
      tutors={[tutor]}
      action={t => (
        <SignInAsButton
          userId={t.teacher_id}
          name={t.teacher_name ?? t.teacher_email}
          role="teacher"
        />
      )}
    />
  );

it('is in the tutors table only where the page asks for it', () => {
  const { unmount } = render(<TutorMetricsTable tutors={[tutor]} />);
  expect(screen.queryByRole('button')).toBeNull();
  unmount();
  renderWithAction();
  expect(button()).toBeTruthy();
});

it('does nothing unless confirmed', async () => {
  confirmAction.mockResolvedValue(false);
  renderWithAction();
  fireEvent.click(button());
  await waitFor(() => expect(confirmAction).toHaveBeenCalled());
  expect(global.fetch).not.toHaveBeenCalled();
});

it('asks the server for that tutor and shows why it refused', async () => {
  confirmAction.mockResolvedValue(true);
  renderWithAction();
  fireEvent.click(button());
  await waitFor(() =>
    expect(toastError).toHaveBeenCalledWith('Enter your two-factor code first')
  );
  expect(global.fetch).toHaveBeenCalledWith(
    '/api/platform/impersonate',
    expect.objectContaining({ body: JSON.stringify({ userId: 'tutor-1' }) })
  );
});
