import { cn } from "@/lib/utils";

export function ValleyMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={cn("h-9 w-9", className)}
      viewBox="0 0 40 40"
      fill="none"
    >
      <rect width="40" height="40" rx="12" className="fill-workspace" />
      <path
        d="M8 24.5c5-9.5 8.8-12.5 12.5-12.5 5 0 6.9 5.6 11.3 5.6"
        className="stroke-lime"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M8 30c5.6-6.2 9.4-8.1 13.1-8.1 4.4 0 6.9 3.1 10.6 3.1"
        className="stroke-paper"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <circle cx="11.5" cy="12" r="3.2" className="fill-lime" />
    </svg>
  );
}

export function Brand({ inverse = false }: { inverse?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <ValleyMark className={inverse ? "[&>rect]:fill-lime [&>path:first-of-type]:stroke-workspace [&>path:last-of-type]:stroke-workspace [&>circle]:fill-workspace" : ""} />
      <div className="leading-none">
        <span className={cn("font-serif text-[1.55rem] tracking-tight", inverse ? "text-workspace" : "text-paper")}>
          Batlis valley
        </span>
        <span className={cn("mt-1 block text-[0.58rem] font-semibold uppercase tracking-[0.24em]", inverse ? "text-workspace/60" : "text-paper/45")}>
          Private Python workspace
        </span>
      </div>
    </div>
  );
}
