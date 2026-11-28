"use client";

import Link from "next/link";
import { Tv } from "lucide-react";

export default function DisplayFloatingButton() {
  return (
    <Link
      href="/display"
      aria-label="Buka Halaman Display TV Toko"
      className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-full bg-primary px-4 py-3 text-primary-content shadow-xl ring-2 ring-base-100/80 transition-all duration-200 hover:scale-105 hover:brightness-105 active:scale-95"
    >
      <Tv className="h-5 w-5 shrink-0" />
      <span className="text-xs font-extrabold tracking-wide uppercase">
        TV Display
      </span>
    </Link>
  );
}