import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/auth-context';
import { createClient } from '@/lib/supabase/client';

export interface UserRoleData {
  role: string;
  institutionId?: string;
  departmentId?: string;
  onboardingCompleted: boolean;
}

export function useUserRole() {
  const { user } = useAuth();
  const [roleData, setRoleData] = useState<UserRoleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadedFor = useRef<string | null>(null);

  const fetchUserRole = async () => {
    if (!user) {
      loadedFor.current = null;
      setRoleData(null);
      setLoading(false);
      return;
    }

    try {
      // Layouts show a spinner instead of the page while this is loading,
      // which discards forms in progress. Only do that for a new person.
      if (loadedFor.current !== user.id) setLoading(true);
      setError(null);

      const supabase = createClient();
      const { data: userData, error: dbError } = await supabase
        .from('users')
        .select('role, institution_id, department_id, onboarding_completed')
        .eq('id', user.id)
        .single();

      if (dbError) {
        console.log('Database not available - role detection failed');
        // No fallback to metadata - require database role
        setError('Database role required but not accessible');
        setRoleData(null);
      } else {
        loadedFor.current = user.id;
        setRoleData({
          role: userData.role || 'student',
          institutionId: userData.institution_id,
          departmentId: userData.department_id,
          onboardingCompleted: userData.onboarding_completed || false,
        });
      }
    } catch (err) {
      console.log('Error fetching user role - database required');
      setRoleData(null);
      setError(
        err instanceof Error ? err.message : 'Failed to fetch user role'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUserRole();
  }, [user?.id]);

  const refreshRole = async () => {
    if (user) {
      await fetchUserRole();
    }
  };

  return {
    roleData,
    loading,
    error,
    refreshRole,
    // Convenience getters
    role: roleData?.role || 'student',
    isTeacher: roleData?.role === 'teacher',
    isStudent: roleData?.role === 'student',
    isAdmin: ['department_admin', 'institution_admin', 'system_admin'].includes(
      roleData?.role || ''
    ),
    hasRole: (role: string) => roleData?.role === role,
    hasAnyRole: (roles: string[]) => roles.includes(roleData?.role || ''),
  };
}
