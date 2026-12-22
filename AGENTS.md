<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Architecture

- Python defaults to a dedicated Pyodide browser worker; optional paired loopback execution sends code directly to the owner’s local companion, never to an app server. Pairing tokens stay in memory and the companion validates an exact origin, loopback Host, and token because it executes with OS account permissions.
- Workspace files live in Lovable Cloud with owner-and-email RLS checks; the UI is never the access-control boundary.
- Account creation is restricted to the owner's email by an Auth lifecycle trigger, with no profiles table because the user chose email-only storage.
- React CodeMirror is loaded only on the client; keep editor and Python runtime code out of the SSR import graph.


- The downloadable Python companion uses a separate persistent virtual environment and temporary workspace; keep its HTTP contract aligned with the local runner so files, notebook cells, installs, and Stop use the same selected runtime.
