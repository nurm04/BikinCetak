"use client";

import { useState, useEffect } from "react";
import { MessageCircle, X, Phone, Mail } from "lucide-react";

export default function ChatFloatingButton() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    if (isOpen) {
      window.addEventListener("keydown", handleKeyDown);
    }
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  return (
    <>
      {/* Tombol Chat Mepet Kanan, Rounded di Sisi Kiri */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Hubungi Kami"
        title="Hubungi Kami"
        className="fixed bottom-20 md:bottom-6 right-0 z-40 inline-flex items-center justify-center bg-primary text-primary-content pl-3.5 pr-3 py-3 rounded-l-full rounded-r-none shadow-lg hover:brightness-105 active:scale-95 transition-all cursor-pointer"
      >
        <MessageCircle className="w-5 h-5" />
      </button>

      {/* Backdrop */}
      <div
        onClick={() => setIsOpen(false)}
        className={`fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] transition-opacity duration-300 ${
          isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      />

      {/* Drawer / Modal Muncul dari Sisi Kanan */}
      <aside
        aria-label="Hubungi Kami"
        className={`fixed top-0 right-0 bottom-0 z-50 w-full max-w-sm bg-base-100 text-base-content shadow-2xl border-l border-base-300 flex flex-col justify-between transition-transform duration-300 ease-out ${
          isOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div>
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-base-300">
            <div className="flex items-center gap-2 font-bold text-base">
              <MessageCircle className="w-4 h-4 text-primary" />
              <span>Hubungi Kami</span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Tutup"
              className="btn btn-sm btn-circle btn-ghost"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Konten Kontak */}
          <div className="p-5 space-y-3">
            <p className="text-xs opacity-70 mb-4">
              Pilih layanan bantuan untuk terhubung dengan tim kami.
            </p>

            <a
              href="https://wa.me/6283831862770?text=Halo%20BikinCetak%2C%20saya%20ingin%20bertanya%20terkait%20layanan%20cetak."
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3.5 p-3.5 rounded-xl border border-base-300 hover:border-primary hover:bg-primary/5 transition"
            >
              <div className="w-10 h-10 rounded-full bg-success/15 text-success flex items-center justify-center shrink-0">
                <Phone className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-sm">CS Layanan Cetak</div>
                <div className="text-xs opacity-65">Fast response (08.00 - 17.00)</div>
              </div>
            </a>

            <a
              href="https://wa.me/6283831862770?text=Halo%20BikinCetak%2C%20saya%20ingin%20konfirmasi%20pesanan%20atau%20pengiriman."
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3.5 p-3.5 rounded-xl border border-base-300 hover:border-primary hover:bg-primary/5 transition"
            >
              <div className="w-10 h-10 rounded-full bg-warning/15 text-warning flex items-center justify-center shrink-0">
                <Phone className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-sm">CS Komplain & Pengiriman</div>
                <div className="text-xs opacity-65">Bantuan status & pengiriman</div>
              </div>
            </a>

            <a
              href="mailto:info@bikincetak.co.id"
              className="flex items-center gap-3.5 p-3.5 rounded-xl border border-base-300 hover:border-primary hover:bg-primary/5 transition"
            >
              <div className="w-10 h-10 rounded-full bg-info/15 text-info flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-sm">Email Support</div>
                <div className="text-xs opacity-65">info@bikincetak.co.id</div>
              </div>
            </a>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-base-300 text-[11px] opacity-60 text-center">
          BikinCetak • Layanan Pelanggan
        </div>
      </aside>
    </>
  );
}