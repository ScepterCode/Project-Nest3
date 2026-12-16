'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ROLE_LABELS } from '@/lib/platform/client';
import { confirmAction, errorMessage, toast } from '@/lib/toast';

/**
 * Switches this browser to a school admin's or tutor's account, after
 * confirming. For platform admin pages; the server decides who may do it
 * (app/api/platform/impersonate/route.ts).
 */
export function SignInAsButton({
  userId,
  name,
  role,
  className,
}: {
  userId: string;
  name: string;
  role: 'teacher' | 'institution_admin';
  className?: string;
}) {
  const [busy, setBusy] = useState(false);

  const signInAs = async () => {
    const ok = await confirmAction({
      title: `Sign in as ${name}?`,
      description: `You'll use ProjectNest as ${name} (${ROLE_LABELS[role]}) to see what they see. Anything you create, edit, delete or send there is really done as them. It's recorded in the activity log, and a banner lets you return to your own account.`,
      confirmLabel: 'Sign in as them',
    });
    if (!ok) return;
    setBusy(true);
    try {
      const response = await fetch('/api/platform/impersonate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(data.error || `Request failed (${response.status})`);
      // Stay busy: the page is about to be replaced.
      window.location.assign('/dashboard');
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't sign in as them"));
      setBusy(false);
    }
  };

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className={className}
      onClick={signInAs}
      disabled={busy}
      aria-label={`Sign in as ${name}`}
    >
      {busy ? 'Signing in…' : 'Sign in as'}
    </Button>
  );
}
