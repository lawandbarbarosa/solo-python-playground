import { createFileRoute } from "@tanstack/react-router";

import { Workspace } from "@/components/workspace";

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({
    meta: [
      { title: "Your workspace · Batlis valley" },
      { name: "description", content: "Write, save, and run Python in your private multi-file coding workspace." },
      { property: "og:title", content: "Your workspace · Batlis valley" },
      { property: "og:description", content: "Write, save, and run Python in your private multi-file coding workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: Workspace,
});
