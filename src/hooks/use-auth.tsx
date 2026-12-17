import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";
import { isOwnerEmail } from "@/lib/workspace";

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  accessError: string | null;
  clearAccessError: () => void;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);

  const refreshUser = useCallback(async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      setUser(null);
      setLoading(false);
      return;
    }
    if (!isOwnerEmail(data.user.email)) {
      setUser(null);
      setAccessError("This account is not allowed to enter Batlis valley.");
      await supabase.auth.signOut();
      setLoading(false);
      return;
    }
    setAccessError(null);
    setUser(data.user);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refreshUser();
    const { data } = supabase.auth.onAuthStateChange(() => {
      window.setTimeout(() => void refreshUser(), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [refreshUser]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      accessError,
      clearAccessError: () => setAccessError(null),
      signOut,
    }),
    [accessError, loading, signOut, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
