import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";
import { isOwnerEmail } from "@/lib/workspace";

export type WorkspaceAuth = { user: User };

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async (): Promise<{ auth: WorkspaceAuth }> => {
    const { data } = await supabase.auth.getUser();
    if (data.user && !isOwnerEmail(data.user.email)) {
      await supabase.auth.signOut();
      throw redirect({ to: "/auth" });
    }
    if (!data.user) throw redirect({ to: "/auth" });
    return { auth: { user: data.user } };
  },
  component: () => <Outlet />,
});
