import { createFileRoute } from "@tanstack/react-router";

import { AuthScreen } from "@/components/auth-screen";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in · Batlis valley" },
      { name: "description", content: "Enter your private Batlis valley Python workspace with the approved email." },
      { property: "og:title", content: "Sign in · Batlis valley" },
      { property: "og:description", content: "Enter your private Batlis valley Python workspace with the approved email." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AuthScreen,
});
