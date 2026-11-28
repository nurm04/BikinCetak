"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Home,
  Pause,
  Play,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { getPengaturan, PengaturanData } from "@/services/pengaturanWebService";

export interface DisplayProductItem {
  id: string;
  name: string;
  categoryName: string;
  image: string[];
  harga_mulai_dari?: number;
  diskon_roles?: Record<string, number>;
}

interface StoreTvDisplayProps {
  products: DisplayProductItem[];
  activeRoleId?: string | null;
}

const DEFAULT_IMAGE =
  "https://admin.bikincetak.co.id/storage/img_web/logobikincetak.ico";

const FALLBACK_LOGO =
  "https://admin.bikincetak.co.id/storage/img_web/logobikincetak.png";

const PROMO_SLIDES = [
  [
    {
      title: "CETAK KILAT,\nHASIL TAJAM",
      sub: "Cocok untuk kebutuhan mendadak & harian usaha Anda.",
    },
    {
      title: "BANTU DESAIN\nSIAP CETAK",
      sub: "Belum punya file siap cetak? Tim kami siap bantu.",
    },
    {
      title: "HARGA HEMAT,\nKUALITAS JUARA",
      sub: "Satuan hingga partai besar dengan proses cepat.",
    },
  ],
  [
    {
      title: "PROMOSI USAHA\nMAKIN TERLIHAT",
      sub: "Banner, stiker, brosur & media cetak pilihan terbaik.",
    },
    {
      title: "PROSES CEPAT\nTANPA RIBET",
      sub: "Pesan mudah dan langsung diproses tim produksi.",
    },
    {
      title: "LAYANAN RAMAH\nDI TOKO",
      sub: "Tanyakan langsung ke kasir untuk pilihan bahan & ukuran.",
    },
  ],
];

const formatRupiah = (amount?: number) => {
  if (!amount || Number.isNaN(Number(amount))) return null;
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(amount));
};

export default function StoreTvDisplay({
  products,
  activeRoleId = null,
}: StoreTvDisplayProps) {
  const safeProducts = useMemo(() => {
    if (products && products.length > 0) return products;
    return [
      {
        id: "sample-1",
        name: "Print A3+",
        categoryName: "Digital Print",
        image: [DEFAULT_IMAGE],
        harga_mulai_dari: 1250,
      },
    ];
  }, [products]);

  const [pengaturan, setPengaturan] = useState<PengaturanData | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [intervalSec, setIntervalSec] = useState(4);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showFullscreenMinimize, setShowFullscreenMinimize] = useState(false);

  useEffect(() => {
    getPengaturan().then((res) => {
      if (res) setPengaturan(res);
    });
  }, []);

  const logoUtama = pengaturan?.logo_utama || FALLBACK_LOGO;
  const namaWebsite = pengaturan?.nama_website
    ? pengaturan.nama_website.split("-")[0].trim().toUpperCase()
    : "BIKIN CETAK";

  useEffect(() => {
    if (!isPlaying || safeProducts.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % safeProducts.length);
    }, intervalSec * 1000);
    return () => clearInterval(timer);
  }, [isPlaying, intervalSec, safeProducts.length]);

  useEffect(() => {
    const handleFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active) {
        setShowFullscreenMinimize(false);
      }
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  useEffect(() => {
    if (!isFullscreen) return;

    const handleMouseMove = (e: MouseEvent) => {
      const nearBottom = window.innerHeight - e.clientY <= 90;
      setShowFullscreenMinimize(nearBottom);
    };

    window.addEventListener("mousemove", handleMouseMove);
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, [isFullscreen]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Abaikan jika browser memblokir fullscreen
    }
  };

  const total = safeProducts.length;
  const activeProduct = safeProducts[currentIndex] || safeProducts[0];
  const currentPromoSet = PROMO_SLIDES[currentIndex % PROMO_SLIDES.length];

  const getDisplayPrice = (item: DisplayProductItem) => {
    let base = Number(item.harga_mulai_dari || 0);
    if (!base) return "HUBUNGI KASIR";
    if (activeRoleId && item.diskon_roles && item.diskon_roles[activeRoleId]) {
      const disc = Number(item.diskon_roles[activeRoleId]);
      if (disc > 0 && disc < 100) {
        base = Math.round(base - (base * disc) / 100);
      }
    }
    return formatRupiah(base) || "HUBUNGI KASIR";
  };

  const getCircularOffset = (idx: number) => {
    let diff = idx - currentIndex;
    const half = total / 2;
    if (diff > half) diff -= total;
    if (diff < -half) diff += total;
    return Math.round(diff * 10) / 10;
  };

  const goPrev = () => {
    setCurrentIndex((prev) => (prev === 0 ? total - 1 : prev - 1));
  };

  const goNext = () => {
    setCurrentIndex((prev) => (prev + 1) % total);
  };

  const getCardStyle = (offset: number) => {
    const abs = Math.abs(offset);

    if (offset === 0) {
      return {
        transform: "translate3d(0px, 0px, 0px) scale(1)",
        zIndex: 30,
        opacity: 1,
        filter: "brightness(1)",
      };
    }
    if (offset === -1) {
      return {
        transform: "translate3d(-220px, 10px, 0px) scale(0.82)",
        zIndex: 20,
        opacity: 0.72,
        filter: "brightness(0.9)",
      };
    }
    if (offset === 1) {
      return {
        transform: "translate3d(220px, 10px, 0px) scale(0.82)",
        zIndex: 20,
        opacity: 0.72,
        filter: "brightness(0.9)",
      };
    }
    if (offset === -2) {
      return {
        transform: "translate3d(-370px, 20px, 0px) scale(0.66)",
        zIndex: 10,
        opacity: 0.4,
        filter: "brightness(0.8)",
      };
    }
    if (offset === 2) {
      return {
        transform: "translate3d(370px, 20px, 0px) scale(0.66)",
        zIndex: 10,
        opacity: 0.4,
        filter: "brightness(0.8)",
      };
    }

    const dir = offset > 0 ? 1 : -1;
    return {
      transform: `translate3d(${dir * (440 + abs * 40)}px, 24px, 0px) scale(0.55)`,
      zIndex: 0,
      opacity: 0,
      pointerEvents: "none" as const,
    };
  };

  return (
    <div className="min-h-screen w-full bg-base-200 text-base-content flex flex-col justify-between overflow-hidden select-none">
      <style jsx>{`
        @keyframes tvFloat {
          0%, 100% {
            transform: translateY(0px);
          }
          50% {
            transform: translateY(-7px);
          }
        }
        .tv-active-float {
          animation: tvFloat 3.2s ease-in-out infinite;
        }
      `}</style>

      {/* AREA UTAMA (KIRI SMARTPHONE + KANAN 3D STACKED CAROUSEL) */}
      <div
        className={`flex-1 flex flex-col md:flex-row ${
          isFullscreen ? "min-h-screen" : "min-h-[calc(100vh-56px)]"
        }`}
      >
        {/* PANEL KIRI: LEBAR PROPORSIONAL SMARTPHONE DENGAN WARNA PRIMARY */}
        <aside className="w-full md:w-85 lg:w-93.75 shrink-0 bg-primary text-primary-content p-6 sm:p-8 flex flex-col justify-between shadow-lg z-40">
          <div>
            {/* LOGO SEPERTI DI NAVBAR */}
            <div className="inline-flex items-center gap-2 rounded-xl bg-base-100 text-base-content px-3.5 py-2 shadow-sm mb-7">
              <div className="relative w-5 h-5 md:w-6 md:h-6 shrink-0">
                <Image
                  src={logoUtama}
                  alt={`${namaWebsite} Logo`}
                  fill
                  unoptimized
                  className="object-contain"
                  priority
                />
              </div>
              <span className="text-lg md:text-xl font-black tracking-tighter">
                {namaWebsite}
              </span>
            </div>

            {/* KATA-KATA IKLAN */}
            <div
              key={`promo-${currentIndex % PROMO_SLIDES.length}`}
              className="space-y-6 transition-all duration-500"
            >
              {currentPromoSet.map((promo, i) => (
                <div key={i} className="space-y-1">
                  <p className="text-xl sm:text-2xl font-extrabold leading-snug tracking-tight whitespace-pre-line">
                    {promo.title}
                  </p>
                  <p className="text-xs sm:text-sm font-medium opacity-85 leading-relaxed">
                    {promo.sub}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8 pt-4 border-t border-primary-content/20 flex items-center justify-between text-xs font-bold opacity-90">
            <span>bikincetak.co.id</span>
            <span>
              {currentIndex + 1} / {total}
            </span>
          </div>
        </aside>

        {/* PANEL KANAN: 3D STACKED CAROUSEL SELARAS TEMA BASE */}
        <section className="flex-1 bg-base-200 flex flex-col items-center justify-between px-4 py-8 sm:px-8 lg:px-12 relative overflow-hidden">
          {/* Header Kategori */}
          <div
            key={`cat-${activeProduct.id}`}
            className="text-center z-20 transition-all duration-300"
          >
            <span className="inline-block text-xs sm:text-sm font-extrabold uppercase tracking-[0.2em] text-primary border-b-2 border-primary pb-1">
              {activeProduct.categoryName}
            </span>
          </div>

          {/* Area Bertumpuk (Stacked Cards + Tombol Kiri/Kanan) */}
          <div className="relative w-full max-w-5xl h-87.5 sm:h-102.5 lg:h-112.5 flex items-center justify-center my-auto">
            {total > 1 && (
              <button
                type="button"
                onClick={goPrev}
                aria-label="Produk Sebelumnya"
                className="hidden sm:flex absolute left-2 lg:left-4 z-40 h-11 w-11 items-center justify-center rounded-full bg-base-100 text-base-content shadow-md border border-base-300 hover:bg-base-100/90 active:scale-95 transition"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            {safeProducts.map((product, idx) => {
              const offset = getCircularOffset(idx);
              if (Math.abs(offset) > 3) return null;

              const imgSrc =
                product.image && product.image.length > 0
                  ? product.image[0]
                  : DEFAULT_IMAGE;
              const style = getCardStyle(offset);
              const isCenter = offset === 0;

              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  style={style}
                  className={`absolute w-57.5 sm:w-72.5 lg:w-82.5 h-75 sm:h-90 lg:h-101.25 rounded-2xl bg-base-100 shadow-xl overflow-hidden transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer will-change-transform ${
                    isCenter
                      ? "border-2 border-primary ring-4 ring-primary/15"
                      : "border border-base-300"
                  }`}
                >
                  <div
                    className={`relative w-full h-full bg-base-100 ${
                      isCenter ? "tv-active-float" : ""
                    }`}
                  >
                    <Image
                      src={imgSrc}
                      alt={product.name}
                      fill
                      unoptimized
                      sizes="(max-width: 768px) 290px, 330px"
                      className="object-contain p-4"
                    />
                  </div>
                </button>
              );
            })}

            {total > 1 && (
              <button
                type="button"
                onClick={goNext}
                aria-label="Produk Berikutnya"
                className="hidden sm:flex absolute right-2 lg:right-4 z-40 h-11 w-11 items-center justify-center rounded-full bg-base-100 text-base-content shadow-md border border-base-300 hover:bg-base-100/90 active:scale-95 transition"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </div>

          {/* Info Produk Aktif & Dots di Bagian Bawah */}
          <div
            key={`info-${activeProduct.id}`}
            className="text-center z-20 max-w-2xl transition-all duration-300"
          >
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-base-content">
              {activeProduct.name}
            </h1>
            <p className="mt-1 text-xs sm:text-sm font-bold uppercase tracking-wider text-base-content/60">
              Mulai dari{" "}
              <span className="text-lg sm:text-2xl font-extrabold text-primary ml-1">
                {getDisplayPrice(activeProduct)}
              </span>
            </p>

            {total > 1 && (
              <div className="mt-4 flex items-center justify-center gap-2 flex-wrap">
                {safeProducts.slice(0, 12).map((prod, idx) => (
                  <button
                    key={`${prod.id}-dot-${idx}`}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    aria-label={`Pilih ${prod.name}`}
                    className={`h-2.5 rounded-full transition-all duration-300 ${
                      idx === currentIndex
                        ? "w-6 bg-primary"
                        : "w-2.5 bg-base-content/25 hover:bg-base-content/45"
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* BAR KONTROL BAWAH (NORMAL) */}
      {!isFullscreen && (
        <footer className="h-14 bg-base-100 border-t border-base-300 text-base-content px-4 sm:px-6 flex items-center justify-between text-xs z-40">
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg bg-base-200 hover:bg-base-300 px-3 py-1.5 font-semibold transition"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Home</span>
            </Link>

            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-base-200 hover:bg-base-300 px-3 py-1.5 font-semibold transition"
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Play</span>
                </>
              )}
            </button>

            <div className="hidden sm:flex items-center gap-1 ml-2">
              <span className="text-base-content/60 mr-1">Jeda:</span>
              {[3, 4, 8].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setIntervalSec(sec)}
                  className={`px-2 py-1 rounded font-bold transition ${
                    intervalSec === sec
                      ? "bg-primary text-primary-content"
                      : "bg-base-200 text-base-content/70 hover:bg-base-300"
                  }`}
                >
                  {sec}d
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-content hover:brightness-105 px-3 py-1.5 font-semibold transition"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Mode TV Fullscreen</span>
          </button>
        </footer>
      )}

      {/* TOMBOL MINIMIZE SAAT FULLSCREEN (MUNCUL KETIKA KURSOR KE BAWAH) */}
      {isFullscreen && (
        <div
          onMouseEnter={() => setShowFullscreenMinimize(true)}
          className={`fixed bottom-4 right-4 z-50 transition-all duration-300 ${
            showFullscreenMinimize
              ? "opacity-100 translate-y-0 pointer-events-auto"
              : "opacity-0 translate-y-3 pointer-events-none"
          }`}
        >
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Keluar Fullscreen"
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-content shadow-lg hover:brightness-105 px-3.5 py-2 text-xs font-semibold transition"
          >
            <Minimize2 className="w-4 h-4" />
            <span>Keluar Fullscreen</span>
          </button>
        </div>
      )}
    </div>
  );
}