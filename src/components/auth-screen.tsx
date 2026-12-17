import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  FileCode2,
  LoaderCircle,
  LockKeyhole,
  Mail,
  Play,
  ShieldCheck,
} from "lucide-react";

import { Brand, ValleyMark } from "@/components/valley-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { authErrorMessage, isOwnerEmail, OWNER_EMAIL, passwordSchema } from "@/lib/workspace";
import { cn } from "@/lib/utils";

type View = "sign-in" | "sign-up" | "forgot" | "confirmed";

export function AuthScreen() {
  const { accessError, clearAccessError } = useAuth();
  const [view, setView] = useState<View>("sign-in");
  const [email, setEmail] = useState(OWNER_EMAIL);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const changeView = (next: View) => {
    setView(next);
    setError(null);
    setNotice(null);
    setPassword("");
    setConfirmPassword("");
    clearAccessError();
  };

  const validateEmail = (): string | null => {
    if (!isOwnerEmail(email)) return "Only the approved private email can access this workspace.";
    return null;
  };

  const handleSignIn = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const emailError = validateEmail();
    if (emailError) return setError(emailError);
    if (!password) return setError("Enter your password.");
    setPending(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    setPending(false);
    if (signInError) setError(authErrorMessage(signInError));
  };

  const handleSignUp = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const emailError = validateEmail();
    if (emailError) return setError(emailError);
    const parsedPassword = passwordSchema.safeParse(password);
    if (!parsedPassword.success) return setError(parsedPassword.error.issues[0]?.message ?? "Choose a stronger password.");
    if (password !== confirmPassword) return setError("The passwords do not match.");

    setPending(true);
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: { emailRedirectTo: window.location.origin },
    });
    setPending(false);
    if (signUpError) return setError(authErrorMessage(signUpError));
    if (!data.session) setView("confirmed");
  };

  const handleForgot = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const emailError = validateEmail();
    if (emailError) return setError(emailError);
    setPending(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setPending(false);
    if (resetError) return setError(authErrorMessage(resetError));
    setNotice("Check your inbox for a secure password-reset link.");
  };

  const onSubmit = view === "sign-up" ? handleSignUp : view === "forgot" ? handleForgot : handleSignIn;

  return (
    <main className="grid min-h-screen bg-paper lg:grid-cols-[1.08fr_0.92fr]">
      <section className="relative hidden min-h-screen overflow-hidden bg-workspace p-12 text-paper lg:flex lg:flex-col lg:justify-between xl:p-16">
        <div className="pointer-events-none absolute inset-0 opacity-55">
          <svg className="absolute -right-20 -top-8 h-[620px] w-[760px]" viewBox="0 0 760 620" fill="none">
            {[0, 1, 2, 3, 4, 5].map((line) => (
              <path
                key={line}
                d={`M${-70 + line * 28} ${410 - line * 24}C${90 + line * 12} ${180 - line * 8} ${240 + line * 18} ${500 - line * 25} ${390 + line * 14} ${300 - line * 20}S${650 + line * 8} ${160 + line * 8} ${830 - line * 4} ${320 + line * 12}`}
                stroke="currentColor"
                className="text-sage/25"
                strokeWidth="1.2"
              />
            ))}
          </svg>
          <div className="absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-lime/10 blur-3xl" />
        </div>

        <Brand />

        <div className="relative z-10 max-w-xl pb-8">
          <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-paper/15 bg-paper/5 px-3 py-1.5 text-xs font-medium text-paper/75">
            <LockKeyhole className="h-3.5 w-3.5 text-lime" />
            Your private corner of the internet
          </div>
          <h1 className="max-w-lg font-serif text-6xl leading-[0.98] tracking-[-0.035em] xl:text-7xl">
            A quiet place for <span className="italic text-lime">loud ideas.</span>
          </h1>
          <p className="mt-7 max-w-md text-base leading-7 text-paper/60">
            Write Python, keep every file in one place, and run your ideas the moment they arrive.
          </p>
          <div className="mt-10 grid max-w-lg grid-cols-3 gap-5 border-t border-paper/10 pt-7">
            {[
              { icon: FileCode2, label: "Multiple files" },
              { icon: Play, label: "Real Python" },
              { icon: ShieldCheck, label: "Private access" },
            ].map(({ icon: Icon, label }) => (
              <div key={label} className="flex items-center gap-2.5 text-xs text-paper/65">
                <Icon className="h-4 w-4 shrink-0 text-lime" />
                {label}
              </div>
            ))}
          </div>
        </div>

        <p className="relative z-10 text-xs tracking-wide text-paper/35">CODE · SAVE · EXPLORE</p>
      </section>

      <section className="flex min-h-screen flex-col bg-paper px-5 py-6 sm:px-10 lg:px-16 xl:px-24">
        <div className="flex items-center justify-between lg:justify-end">
          <div className="lg:hidden">
            <Brand inverse />
          </div>
          <div className="hidden items-center gap-2 text-xs font-medium text-foreground/55 sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-moss" />
            Private workspace
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-12">
          {view === "confirmed" ? (
            <div className="text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-lime/45 text-workspace">
                <Mail className="h-7 w-7" />
              </div>
              <h2 className="mt-7 font-serif text-4xl tracking-tight">One last step</h2>
              <p className="mt-4 text-sm leading-6 text-muted-foreground">
                We sent a confirmation link to <span className="font-medium text-foreground">{email}</span>. Open it to activate your private workspace.
              </p>
              <div className="mt-6 rounded-xl border border-moss/15 bg-moss/5 p-4 text-left text-sm leading-6 text-foreground/70">
                After confirming, return here and sign in with your new password.
              </div>
              <Button className="mt-7 w-full" onClick={() => changeView("sign-in")}>
                Back to sign in <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <>
              {view === "forgot" && (
                <button
                  type="button"
                  onClick={() => changeView("sign-in")}
                  className="mb-7 inline-flex w-fit items-center gap-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
                </button>
              )}
              <div className="mb-8">
                <p className="mb-3 text-[0.68rem] font-bold uppercase tracking-[0.2em] text-moss">
                  {view === "forgot" ? "Account recovery" : "Welcome to your workspace"}
                </p>
                <h2 className="font-serif text-[2.75rem] leading-tight tracking-[-0.025em] text-foreground">
                  {view === "sign-in" && "Good to see you."}
                  {view === "sign-up" && "Claim your valley."}
                  {view === "forgot" && "Reset your password."}
                </h2>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                  {view === "sign-in" && "Sign in with the one approved email to continue."}
                  {view === "sign-up" && "Create the password for your private account. You’ll confirm your email next."}
                  {view === "forgot" && "We’ll send a secure reset link to the approved email."}
                </p>
              </div>

              {view !== "forgot" && (
                <div className="mb-7 grid grid-cols-2 rounded-xl bg-secondary p-1" role="tablist" aria-label="Account access">
                  {(["sign-in", "sign-up"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={view === tab}
                      onClick={() => changeView(tab)}
                      className={cn(
                        "rounded-[0.65rem] px-4 py-2.5 text-sm font-medium transition-all",
                        view === tab ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {tab === "sign-in" ? "Sign in" : "Create account"}
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={onSubmit} className="space-y-5" noValidate>
                <div className="space-y-2">
                  <Label htmlFor="email" className="text-xs font-semibold">Email address</Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      autoComplete="email"
                      className="h-12 border-input bg-card pl-10 shadow-none"
                      required
                    />
                  </div>
                  <p className="flex items-center gap-1.5 text-[0.68rem] text-muted-foreground">
                    <LockKeyhole className="h-3 w-3" /> Access is limited to this approved address.
                  </p>
                </div>

                {view !== "forgot" && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="password" className="text-xs font-semibold">Password</Label>
                      {view === "sign-in" && (
                        <button type="button" onClick={() => changeView("forgot")} className="text-xs font-medium text-moss hover:underline">
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <Input
                        id="password"
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        autoComplete={view === "sign-up" ? "new-password" : "current-password"}
                        placeholder={view === "sign-up" ? "At least 8 characters" : "Your password"}
                        className="h-12 border-input bg-card pr-11 shadow-none"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((visible) => !visible)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {view === "sign-up" && (
                  <div className="space-y-2">
                    <Label htmlFor="confirm-password" className="text-xs font-semibold">Confirm password</Label>
                    <Input
                      id="confirm-password"
                      type={showPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      autoComplete="new-password"
                      placeholder="Type it once more"
                      className="h-12 border-input bg-card shadow-none"
                      required
                    />
                  </div>
                )}

                {(error || accessError) && (
                  <div role="alert" className="rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm leading-5 text-destructive">
                    {error || accessError}
                  </div>
                )}
                {notice && (
                  <div role="status" className="flex gap-2.5 rounded-xl border border-moss/20 bg-moss/5 px-4 py-3 text-sm leading-5 text-moss">
                    <Check className="mt-0.5 h-4 w-4 shrink-0" /> {notice}
                  </div>
                )}

                <Button type="submit" disabled={pending} className="h-12 w-full rounded-xl text-sm font-semibold">
                  {pending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <LockKeyhole className="h-4 w-4" />}
                  {pending ? "Please wait…" : view === "sign-up" ? "Create private account" : view === "forgot" ? "Send reset link" : "Enter workspace"}
                  {!pending && <ArrowRight className="ml-auto h-4 w-4" />}
                </Button>
              </form>
            </>
          )}
        </div>

        <div className="flex items-center justify-center gap-2 text-center text-[0.68rem] text-muted-foreground">
          <ValleyMark className="h-5 w-5" />
          Your files stay private. Your code runs in your browser.
        </div>
      </section>
    </main>
  );
}
