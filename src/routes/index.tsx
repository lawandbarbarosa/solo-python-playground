import { createFileRoute } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";

import { AuthScreen } from "@/components/auth-screen";
import { ValleyMark } from "@/components/valley-mark";
import { Workspace } from "@/components/workspace";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Batlis valley · Your private Python workspace" },
      { name: "description", content: "Write, save, and run Python in your private multi-file coding workspace." },
      { property: "og:title", content: "Batlis valley · Your private Python workspace" },
      { property: "og:description", content: "Write, save, and run Python in your private multi-file coding workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-workspace text-paper">
        <div className="text-center">
          <ValleyMark className="mx-auto h-12 w-12" />
          <p className="mt-5 font-serif text-3xl">Batlis valley</p>
          <LoaderCircle className="mx-auto mt-6 h-4 w-4 animate-spin text-lime" />
          <span className="sr-only">Checking your private session</span>
        </div>
      </main>
    );
  }

  return user ? <Workspace /> : <AuthScreen />;
}
