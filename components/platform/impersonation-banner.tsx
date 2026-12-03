'use client';

import { useEffect, useState } from 'react';
import { UserCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { readBanner, type Banner } from '@/lib/platform/impersonation';
import { toast } from '@/lib/toast';

/** Shown on every dashboard page while a platform admin is signed in as someone. */
export function ImpersonationBanner() {
  const [banner, setBanner] = useState<Banner | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => setBanner(readBanner()), []);
  if (!banner) return null;

  const leave = async () => {
    setLeaving(true);
    try {
      const response = await fetch('/api/platform/impersonate/stop', {
        method: 'POST',
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        toast.error(data.error || "Couldn't return to your account");
        window.location.assign(data.signedOut ? '/auth/login' : '/dashboard');
        return;
      }
      window.location.assign('/dashboard/platform/people');
    } catch {
      toast.error("Couldn't return to your account");
      setLeaving(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-amber-400 px-4 py-2 text-sm text-amber-950 print:hidden">
      <UserCheck className="h-4 w-4 shrink-0" />
      <span>
        You&apos;re signed in as <strong>{banner.name}</strong> ({banner.role}
        ). Everything you do here is done as them and recorded.
      </span>
      <Button
        size="sm"
        variant="outline"
        className="h-7 border-amber-950/30 bg-white/70 hover:bg-white"
        onClick={leave}
        disabled={leaving}
      >
        {leaving ? 'Returning…' : 'Return to my account'}
      </Button>
    </div>
  );
}
