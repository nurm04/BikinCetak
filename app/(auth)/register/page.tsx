import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import RegisterFormWA from "@/app/(auth)/register/RegisterFormWA";
import Image from "next/image";
import { Metadata } from "next";
import { getPengaturan } from "@/services/pengaturanWebService";

export const metadata: Metadata = {
  title: "Register",
};

export default async function RegisterPage() {
  const pengaturan = await getPengaturan();

  const fallbackLogo = "https://admin.bikincetak.co.id/storage/img_web/logobikincetak.png";
  const logoUtama = pengaturan?.logo_utama || fallbackLogo;

  return (
    <main className="min-h-screen bg-base-200 flex items-center justify-center px-4 py-10">
      <Link 
        href="/" 
        className="z-10 absolute top-6 left-6 btn btn-ghost btn-sm gap-2 uppercase font-black text-[10px] opacity-50 hover:opacity-100"
      >
        <ArrowLeft size={16} /> Kembali
      </Link>

      <div className="card w-full max-w-md bg-base-100 shadow-2xl border border-base-content/5 rounded-[2.5rem] overflow-hidden">
        <div className="card-body p-8 md:p-12">
          <div className="flex flex-col items-center mb-10">
            <div className="relative w-16 h-16 mb-2">
              <Image 
                src={logoUtama}
                alt="Logo" 
                fill 
                unoptimized
                className="object-contain"
                priority
              />
            </div>
            <div className="h-1.5 w-8 bg-primary rounded-full"></div>
          </div>

          <RegisterFormWA />

          <p className="mt-10 text-center text-[11px] font-medium opacity-50">
            Sudah punya akun?
            <Link href="/login" className="text-primary font-black link-hover uppercase ml-1 tracking-wider">
              Masuk Disini
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}