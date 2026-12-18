import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";
import type { WorkspaceAuth } from "@/routes/_authenticated/route";

const routeApi = getRouteApi("/_authenticated");

export function useAuth(): { user: User; signOut: () => Promise<void> } {
  const { auth } = routeApi.useRouteContext() as { auth: WorkspaceAuth };
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const signOut = async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  };

  return { user: auth.user, signOut };
}
