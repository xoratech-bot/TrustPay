import { useId } from "react";
import { cn } from "@/lib/utils";

/** TrustPay mark: a folded "P" ribbon, blue to turquoise. */
export function LogoMark({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  const a = `tp-a-${uid}`;
  const b = `tp-b-${uid}`;
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden="true">
      <defs>
        <linearGradient id={a} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3B6BFF" />
          <stop offset="1" stopColor="#1E46D6" />
        </linearGradient>
        <linearGradient id={b} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#315FEA" />
          <stop offset="1" stopColor="#13B8A6" />
        </linearGradient>
      </defs>
      <path d="M5 4h13.5a8.5 8.5 0 0 1 0 17H13v-6h5.5a2.5 2.5 0 0 0 0-5H5z" fill={`url(#${a})`} />
      <path d="M5 10h8v18l-8-4z" fill={`url(#${b})`} />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      <span className="text-[19px] font-bold tracking-tight">
        Trust<span className="text-primary">Pay</span>
      </span>
    </span>
  );
}
