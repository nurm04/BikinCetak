"use client";

import Link from "next/link";
import { Tv } from "lucide-react";

export default function DisplayFloatingButton() {
  return (
    <Link
      href="/display"
      aria-label="Buka Halaman Display TV Toko"
      className="hidden md:inline-flex fixed bottom-6 left-0 z-40 items-center gap-2 bg-primary text-primary-content pl-3.5 pr-4 py-2.5 rounded-r-full rounded-l-none text-xs font-bold shadow-lg hover:brightness-105 active:scale-95 transition-all"
    >
      <Tv className="h-5 w-5 shrink-0" />
    </Link>
  );
}