import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Check, KeyRound, LoaderCircle, LockKeyhole } from "lucide-react";

import { Brand } from "@/components/valley-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { authErrorMessage, passwordSchema } from "@/lib/workspace";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset your password · Batlis valley" },
      { name: "description", content: "Securely reset the password for your private Batlis valley Python workspace." },
      { property: "og:title", content: "Reset your password · Batlis valley" },
      { property: "og:description", content: "Securely reset the password for your private Batlis valley Python workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const [validLink, setValidLink] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    const parameters = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    setValidLink(parameters.get("type") === "recovery");
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "Choose a stronger password.");
    if (password !== confirmation) return setError("The passwords do not match.");
    setPending(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setPending(false);
    if (updateError) return setError(authErrorMessage(updateError));
    setComplete(true);
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-workspace px-5 py-10">
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full text-sage/15" preserveAspectRatio="none" viewBox="0 0 1000 700" fill="none">
        <path d="M-80 570C160 220 330 690 510 380S800 140 1100 430" stroke="currentColor" />
        <path d="M-80 620C160 270 330 740 510 430S800 190 1100 480" stroke="currentColor" />
        <path d="M-80 520C160 170 330 640 510 330S800 90 1100 380" stroke="currentColor" />
      </svg>
      <div className="relative w-full max-w-md rounded-3xl border border-paper/10 bg-paper p-7 shadow-2xl sm:p-10">
        <Brand inverse />
        {validLink === null ? (
          <div className="flex justify-center py-20"><LoaderCircle className="h-6 w-6 animate-spin text-moss" /></div>
        ) : complete ? (
          <div className="pt-10 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-lime/45 text-workspace"><Check className="h-6 w-6" /></div>
            <h1 className="mt-6 font-serif text-4xl">Password updated.</h1>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">Your new password is ready. You can now enter your private workspace.</p>
            <Button asChild className="mt-7 h-12 w-full rounded-xl"><Link to="/">Open Batlis valley <ArrowRight className="h-4 w-4" /></Link></Button>
          </div>
        ) : validLink ? (
          <>
            <div className="mt-10">
              <p className="text-[0.68rem] font-bold uppercase tracking-[0.2em] text-moss">Account recovery</p>
              <h1 className="mt-3 font-serif text-4xl tracking-tight">Choose a new password.</h1>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">Use at least 8 characters. This link only opens a password reset, not your files.</p>
            </div>
            <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
              <div className="space-y-2">
                <Label htmlFor="new-password">New password</Label>
                <Input id="new-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" className="h-12 bg-card" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-new-password">Confirm new password</Label>
                <Input id="confirm-new-password" type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" className="h-12 bg-card" required />
              </div>
              {error && <div role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}</div>}
              <Button type="submit" disabled={pending} className="h-12 w-full rounded-xl">
                {pending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                {pending ? "Updating…" : "Update password"}
              </Button>
            </form>
          </>
        ) : (
          <div className="pt-10 text-center">
            <LockKeyhole className="mx-auto h-8 w-8 text-moss" />
            <h1 className="mt-6 font-serif text-4xl">This link has expired.</h1>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">Password-reset links can only be used for a limited time. Request a fresh link from the sign-in page.</p>
            <Button asChild className="mt-7 h-12 w-full rounded-xl"><Link to="/">Back to sign in <ArrowRight className="h-4 w-4" /></Link></Button>
          </div>
        )}
      </div>
    </main>
  );
}
