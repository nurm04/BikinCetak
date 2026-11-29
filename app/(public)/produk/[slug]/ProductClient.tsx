/* eslint-disable prefer-const */
/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable react-hooks/exhaustive-deps */
"use client";

import { useState, useMemo, ReactNode, useEffect, useCallback } from "react";
import FormPesan from "../../../../components/shared/FormPesan";
import { ItemDetailData, SkuDetail, OpsiFinishing, HargaBertingkat } from "@/services/itemService"; 
import { addCart, RincianDiskonAPI, CustomAttributeValue } from "@/services/cartService";
import { useRouter } from "next/navigation";
import ProductCarousel from "@/components/shared/ProductCarousel";
import ProductRow from "@/components/shared/ProductRow";
import FileUpload, { FileDesainPayload } from "@/components/ui/FileUpload";
import { ShoppingBag, CreditCard, Award, CheckCircle, Truck, ShieldCheck, Info, Clock, HelpCircle } from "lucide-react";
import AlertPopup from "@/components/ui/AlertPopup";
import { slugify } from "@/lib/utils";

interface ProductClientLayoutProps {
  itemDetail: ItemDetailData; 
  initialSku: SkuDetail | null;
  recommendations: { 
    name: string; 
    image: string[];
    id?: string; 
    harga_mulai_dari?: number; 
    diskon_roles?: Record<string, number>; 
  }[];
  activeRoleId?: string | null;
  idAlamatUtama?: string;
  isLoggedIn?: boolean; 
}

export default function ProductClientLayout({ itemDetail, initialSku, recommendations, activeRoleId, idAlamatUtama, isLoggedIn }: ProductClientLayoutProps) {
  const router = useRouter();
  const [cartLoading, setCartLoading] = useState<boolean>(false);
  const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

  const targetSku = initialSku || (itemDetail?.skus?.[0] ?? null);

  const getLabelBersih = useCallback((nama_sku: string, skuKombinasiPilihan?: string[]) => {
    let labelBersih = nama_sku;
    
    const prefix1 = `${itemDetail.id_produk}-${itemDetail.nama_produk}-`;
    
    if (labelBersih.startsWith(prefix1)) {
      labelBersih = labelBersih.substring(prefix1.length);
    } else {
      const escProd = itemDetail.nama_produk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`^(?:[A-Z0-9]+-\\d+-)?${escProd}-?`, 'i');
      labelBersih = labelBersih.replace(regex, '');
    }
    
    // Cek apakah SKU INI benar-benar punya id_pilihan yang berasal dari varian tambahan
    const varianTambahan = itemDetail.varians?.filter(v => v.jenis_varian === 'tambahan') || [];
    let hasExtraVariantInThisSku = false;
    
    if (skuKombinasiPilihan && Array.isArray(skuKombinasiPilihan)) {
        hasExtraVariantInThisSku = varianTambahan.some(v => 
            v.pilihan_varian.some(pv => skuKombinasiPilihan.includes(pv.id_pilihan))
        );
    }

    // Hanya potong nama dari belakang JIKA sku ini terbukti punya varian tambahan
    if (hasExtraVariantInThisSku && labelBersih.includes('-')) {
      const lastDashIndex = labelBersih.lastIndexOf('-');
      labelBersih = labelBersih.substring(0, lastDashIndex).trim();
    }

    return labelBersih || "Standar";
  }, [itemDetail]);

  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>(() => {
    const defaults: Record<string, string> = { 
      qty: "1", 
      catatan: "", 
      jumlah_halaman: "1",
      Panjang: "1",
      Lebar: "1"
    };

    if (targetSku && itemDetail) {
      // Pass kombinasi pilihan agar tidak salah potong
      defaults["kombinasi_utama"] = getLabelBersih(targetSku.nama_sku, targetSku.kombinasi_pilihan);

      const varianTambahanDefs = itemDetail.varians?.filter(v => v.jenis_varian === 'tambahan') || [];
      varianTambahanDefs.forEach(v => {
        const matched = v.pilihan_varian.find(pv => targetSku.kombinasi_pilihan?.includes(pv.id_pilihan));
        defaults[v.id_varian] = matched ? matched.id_pilihan : (v.pilihan_varian[0]?.id_pilihan || "");
      });
    }

    return defaults;
  });
  
  const [selectedFinishing, setSelectedFinishing] = useState<Record<string, OpsiFinishing | null>>({});
  const [selectedPengerjaanTitle, setSelectedPengerjaanTitle] = useState<string>("");

  const [fileDesain, setFileDesain] = useState<FileDesainPayload>({
    tipe_file: "upload",
    file: null,
    link_file: "",
  });
  
  const [popup, setPopup] = useState<{
    isOpen: boolean; title: string; message: string; type: "success" | "error" | "warning" | "info"; link?: string;
  }>({ isOpen: false, title: "", message: "", type: "info" });

  const currentQty = parseInt(selectedOptions.qty || "0", 10) || 0;

  const fieldsUtama = useMemo(() => {
    if (!itemDetail?.skus || itemDetail.skus.length === 0) return [];
    const uniqueSkuLabels = new Map<string, string>(); 
    itemDetail.skus.forEach(s => {
      const labelBersih = getLabelBersih(s.nama_sku, s.kombinasi_pilihan);
      if (!uniqueSkuLabels.has(labelBersih)) {
        uniqueSkuLabels.set(labelBersih, labelBersih);
      }
    });

    return [
      {
        name: "kombinasi_utama",
        label: "Pilihan Spesifikasi Dasar",
        options: Array.from(uniqueSkuLabels.keys()).map(label => ({ label, value: label }))
      }
    ];
  }, [itemDetail, getLabelBersih]);

  const fieldsTambahan = useMemo(() => {
    if (!itemDetail?.varians || itemDetail.varians.length === 0) return [];
    
    const varianTambahan = itemDetail.varians.filter(v => v.jenis_varian === 'tambahan');
    if (varianTambahan.length === 0) return [];

    const selectedUtama = selectedOptions["kombinasi_utama"];
    const validSkus = itemDetail.skus.filter(s => getLabelBersih(s.nama_sku, s.kombinasi_pilihan) === selectedUtama);

    const availableOptionIds = new Set<string>();
    validSkus.forEach(sku => {
      if (sku.kombinasi_pilihan && Array.isArray(sku.kombinasi_pilihan)) {
        sku.kombinasi_pilihan.forEach(id => availableOptionIds.add(id));
      }
    });

    const result = [];
    for (const v of varianTambahan) {
      const validOptions = v.pilihan_varian.filter(pv => availableOptionIds.has(pv.id_pilihan));
      
      // Varian hanya di-render jika ada opsinya untuk SKU base ini
      if (validOptions.length > 0) {
        result.push({
          name: v.id_varian,
          label: v.nama_varian,
          options: validOptions.map(pv => ({ label: pv.nama_pilihan, value: pv.id_pilihan }))
        });
      }
    }
    return result;
  }, [itemDetail, selectedOptions["kombinasi_utama"], getLabelBersih]);

  const sku = useMemo<SkuDetail | null>(() => {
    if (!itemDetail || !itemDetail.skus) return null;

    const selectedUtama = selectedOptions["kombinasi_utama"];
    
    // Hanya periksa ID opsi varian yang saat ini aktif/muncul di form
    const activeVarianIds = fieldsTambahan.map(f => f.name);
    const selectedTambahanIds = activeVarianIds.map(name => selectedOptions[name]).filter(Boolean);

    for (const s of itemDetail.skus) {
      let isUtamaMatch = true;
      if (selectedUtama) {
        const labelBersih = getLabelBersih(s.nama_sku, s.kombinasi_pilihan);
        isUtamaMatch = labelBersih === selectedUtama;
      }

      let isTambahanMatch = true;
      if (activeVarianIds.length > 0 && selectedTambahanIds.length > 0) {
        isTambahanMatch = selectedTambahanIds.every(id => s.kombinasi_pilihan?.includes(id));
      }

      if (isUtamaMatch && isTambahanMatch) return s;
    }

    return itemDetail.skus[0] || null;
  }, [selectedOptions, itemDetail, getLabelBersih, fieldsTambahan]);

  useEffect(() => {
    if (sku?.nama_sku && typeof window !== "undefined") {
      const skuSlug = slugify(sku.nama_sku);
      const targetPath = `/produk/${skuSlug}`;
      if (window.location.pathname !== targetPath) {
        window.history.replaceState(null, "", targetPath);
      }
    }
  }, [sku?.nama_sku]);

  // 👇 PERBAIKAN: ATURAN DEFAULT FINISHING DI-SET DISINI AGAR SOLID 👇
  useEffect(() => {
    if (!sku) {
      setSelectedFinishing({});
      return;
    }
    const defaultFinishing: Record<string, OpsiFinishing | null> = {};
    if (sku.opsi_finishing) {
      const groups: Record<string, OpsiFinishing[]> = {};
      sku.opsi_finishing.forEach((fin) => {
        if (!groups[fin.kategori_finishing]) groups[fin.kategori_finishing] = [];
        groups[fin.kategori_finishing].push(fin);
      });
      
      Object.entries(groups).forEach(([kategori, options]) => {
        // Aturan 1 & 2: Cari yang harganya 0, jadikan default
        const zeroAddon = options.find((a) => Number(a.harga_tambahan) === 0);
        
        if (zeroAddon) {
          defaultFinishing[kategori] = zeroAddon; 
        } else {
          // Aturan 3: Jika semua bayar, default-nya null ("Tanpa...")
          defaultFinishing[kategori] = null; 
        }
      });
    }
    setSelectedFinishing(defaultFinishing);
  }, [sku?.id_sku]);

  const kelipatanOrder = useMemo(() => {
      return Number(sku?.kelipatan_pesan) || 1;
  }, [sku]);

  const effectiveQtyForTier = useMemo(() => {
      let baseQty = currentQty;
      if (sku?.tipe_kalkulasi === 'cetak_meteran') {
          const luas = parseFloat(selectedOptions['Luas Dihargai (m2)']);
          if (!isNaN(luas) && luas > 0) {
              baseQty = baseQty * luas;
          }
      }
      return baseQty;
  }, [currentQty, selectedOptions, sku?.tipe_kalkulasi]);

  const availablePengerjaan = useMemo(() => {
      if (!sku || !sku.harga_bertingkat) return [];
      
      const originalSlaOrder = Array.from(new Set(sku.harga_bertingkat.map(t => t.pengerjaan)));
      const uniqueMins = Array.from(new Set(sku.harga_bertingkat.map(t => Number(t.min)))).sort((a, b) => a - b);
      
      let activeMinRow = uniqueMins[0] || 1;
      for (let i = 0; i < uniqueMins.length; i++) {
          if (effectiveQtyForTier >= uniqueMins[i]) {
              activeMinRow = uniqueMins[i];
          }
      }

      const validSlasInActiveRow = sku.harga_bertingkat
          .filter(t => Number(t.min) === activeMinRow && Number(t.nilai) > 0)
          .map(t => t.pengerjaan);

      return originalSlaOrder.filter(sla => validSlasInActiveRow.includes(sla));
  }, [sku, effectiveQtyForTier]);
  
  useEffect(() => {
    if (availablePengerjaan.length > 0) {
        if (!availablePengerjaan.includes(selectedPengerjaanTitle)) {
            setSelectedPengerjaanTitle(availablePengerjaan[0]);
        }
    } else {
        setSelectedPengerjaanTitle("");
    }
  }, [availablePengerjaan, selectedPengerjaanTitle]);

  const activeHargaTiers = useMemo<HargaBertingkat[]>(() => {
      if (!sku || !sku.harga_bertingkat) return [];

      const originalSlaOrder = Array.from(new Set(sku.harga_bertingkat.map(t => t.pengerjaan)));
      const uniqueMins = Array.from(new Set(
          sku.harga_bertingkat.filter(t => Number(t.nilai) > 0).map(t => Number(t.min))
      )).sort((a, b) => a - b);

      const finalTiers: HargaBertingkat[] = [];

      uniqueMins.forEach(minQty => {
          const tiersInRow = sku.harga_bertingkat.filter(t => Number(t.min) === minQty);
          const selectedTier = tiersInRow.find(t => t.pengerjaan === selectedPengerjaanTitle && Number(t.nilai) > 0);

          if (selectedTier) {
              finalTiers.push(selectedTier);
          } else {
              for (const sla of originalSlaOrder) {
                  const fallbackTier = tiersInRow.find(t => t.pengerjaan === sla && Number(t.nilai) > 0);
                  if (fallbackTier) {
                      finalTiers.push(fallbackTier);
                      break; 
                  }
              }
          }
      });

      return finalTiers.sort((a, b) => Number(a.min) - Number(b.min));
  }, [sku, selectedPengerjaanTitle]);

  const hargaDasarSlaQtySatu = useMemo(() => {
      if (activeHargaTiers.length === 0) return Number(sku?.harga_dasar) || 0;
      const tier1 = activeHargaTiers.find(h => Number(h.min) === 1);
      if (tier1) return Number(tier1.nilai);
      return Number(activeHargaTiers[0].nilai);
  }, [activeHargaTiers, sku]);

  const activeTierObj = useMemo(() => {
      if (activeHargaTiers.length === 0) return null;
      let active: HargaBertingkat | null = null;
      for (let i = 0; i < activeHargaTiers.length; i++) {
          if (effectiveQtyForTier >= Number(activeHargaTiers[i].min)) {
              active = activeHargaTiers[i];
          }
      }
      return active;
  }, [activeHargaTiers, effectiveQtyForTier]);

  const currentTierPrice = useMemo(() => {
      if (activeTierObj) return Number(activeTierObj.nilai);
      return hargaDasarSlaQtySatu;
  }, [activeTierObj, hargaDasarSlaQtySatu]);

  const diskonGrosirPerPcs = useMemo(() => {
      return Math.max(0, hargaDasarSlaQtySatu - currentTierPrice);
  }, [hargaDasarSlaQtySatu, currentTierPrice]);

  const activeDiscount = useMemo(() => {
    if (!sku || !sku.diskon_customer || !activeRoleId) return null;
    return sku.diskon_customer.find(d => String(d.id_role_customer) === String(activeRoleId)) || null;
  }, [sku, activeRoleId]);

  const diskonMemberPerPcs = useMemo(() => {
      if (!activeDiscount) return 0;
      const nominalDiskon = Number(activeDiscount.nilai);
      return activeDiscount.tipe === "persen" 
        ? currentTierPrice * (Number(activeDiscount.nilai) / 100) 
        : nominalDiskon;
  }, [activeDiscount, currentTierPrice]);

  const totalDiskonSatuan = useMemo(() => diskonGrosirPerPcs + diskonMemberPerPcs, [diskonGrosirPerPcs, diskonMemberPerPcs]);
  
  const hargaSatuanNet = useMemo(() => Math.max(0, currentTierPrice - diskonMemberPerPcs), [currentTierPrice, diskonMemberPerPcs]);

  const valPanjang = selectedOptions['Panjang'];
  const valLebar = selectedOptions['Lebar'];

  useEffect(() => {
    if (sku?.tipe_kalkulasi === 'cetak_meteran') {
      const p = parseFloat(valPanjang) || 1;
      const l = parseFloat(valLebar) || 1;
      const luasMurni = p * l;
      const minDim = Math.min(p, l);
      const maxDim = Math.max(p, l);

      const rollSizes = [0.9, 1.2, 1.5, 1.6, 1.8, 2.0, 2.2, 2.5, 2.6, 2.8, 3.2];
      let lebarBahan = rollSizes.find(size => size >= minDim);
      
      if (!lebarBahan) lebarBahan = Math.ceil(minDim);

      const luasDihargai = Math.max(lebarBahan * maxDim, 1); 

      if (
        selectedOptions['Luas Murni (m2)'] !== luasMurni.toFixed(2) ||
        selectedOptions['Lebar Bahan Dihitung'] !== lebarBahan.toFixed(2) ||
        selectedOptions['Luas Dihargai (m2)'] !== luasDihargai.toFixed(2)
      ) {
        setSelectedOptions(prev => ({
          ...prev,
          'Luas Murni (m2)': luasMurni.toFixed(2),
          'Lebar Bahan Dihitung': lebarBahan.toFixed(2),
          'Luas Dihargai (m2)': luasDihargai.toFixed(2)
        }));
      }
    }
  }, [valPanjang, valLebar, sku?.tipe_kalkulasi]);
  
  const sisiCetakMultiplier = useMemo(() => {
    if (sku?.tipe_kalkulasi === 'cetak_buku') {
      let sisi = 1;
      const namaSku = (sku.nama_sku || '').toLowerCase();
      if (namaSku.includes('2 sisi') || namaSku.includes('dua sisi') || namaSku.includes('bolak')) {
          sisi = 2;
      }
      return sisi;
    }
    return 1;
  }, [sku?.tipe_kalkulasi, sku?.nama_sku]);

  const jumlahHalaman = useMemo(() => {
    if (sku?.tipe_kalkulasi !== 'cetak_buku') return 1;
    const val = parseInt(selectedOptions.jumlah_halaman || "1", 10);
    return isNaN(val) || val < 1 ? 1 : val; 
  }, [sku?.tipe_kalkulasi, selectedOptions.jumlah_halaman]);

  const biayaHalamanPerBuku = useMemo(() => {
    if (sku?.tipe_kalkulasi === 'cetak_buku') {
      const halamanDicharge = Math.max(0, jumlahHalaman - 1);
      return halamanDicharge * currentTierPrice; 
    }
    return 0;
  }, [sku?.tipe_kalkulasi, jumlahHalaman, currentTierPrice]);

  const hargaSatuProdukFull = useMemo(() => {
    let net = hargaSatuanNet + biayaHalamanPerBuku;
    if (sku?.tipe_kalkulasi === 'cetak_meteran') {
      let luas = parseFloat(selectedOptions['Luas Dihargai (m2)']);
      if (isNaN(luas) || luas < 1) luas = 1;
      net = net * luas;
    }
    return net;
  }, [hargaSatuanNet, biayaHalamanPerBuku, sku?.tipe_kalkulasi, selectedOptions]);

  const hargaDasarFullUI = useMemo(() => {
    let base = currentTierPrice;
    let net = base + biayaHalamanPerBuku;
    if (sku?.tipe_kalkulasi === 'cetak_meteran') {
      let luas = parseFloat(selectedOptions['Luas Dihargai (m2)']);
      if (isNaN(luas) || luas < 1) luas = 1;
      net = net * luas;
    }
    return net;
  }, [currentTierPrice, biayaHalamanPerBuku, sku?.tipe_kalkulasi, selectedOptions]);

  const getActiveFinishingPrice = (finishingObj: OpsiFinishing, qtyPesan: number) => {
    let activeHarga = Number(finishingObj.harga_tambahan) || 0;
    let activeTipe = finishingObj.tipe || 'nominal';

    if (finishingObj.harga_bertingkat && finishingObj.harga_bertingkat.length > 0) {
        const sortedTiers = [...finishingObj.harga_bertingkat].sort((a, b) => Number(a.min) - Number(b.min));
        let activeTier: HargaBertingkat | null = null;
        
        for (let i = 0; i < sortedTiers.length; i++) {
            if (qtyPesan >= Number(sortedTiers[i].min)) {
                activeTier = sortedTiers[i];
            }
        }
        
        if (activeTier && Number(activeTier.nilai) !== 0) {
            activeHarga = Number(activeTier.nilai);
            activeTipe = activeTier.tipe as "nominal" | "persen";
        }
    }
    return { harga: activeHarga, tipe: activeTipe };
  };
  
  const totalFinishing = useMemo(() => {
    let total = 0;
    Object.values(selectedFinishing).forEach((fin) => {
      if (!fin) return;
      let biaya = 0;
      const { harga, tipe } = getActiveFinishingPrice(fin, effectiveQtyForTier);

      if (tipe === 'persen') {
        biaya = hargaSatuProdukFull * (harga / 100);
      } else {
        biaya = harga || 0;

        const isKaliDimensi = fin.kali_dimensi === true || String(fin.kali_dimensi) === '1';

        if (isKaliDimensi) {
            if (sku?.tipe_kalkulasi === 'cetak_meteran') {
                const luas = parseFloat(selectedOptions['Luas Dihargai (m2)']);
                if (!isNaN(luas) && luas > 0) {
                    biaya = biaya * luas;
                }
            } else if (sku?.tipe_kalkulasi === 'cetak_buku') {
                const hal = parseInt(selectedOptions['jumlah_halaman'], 10);
                if (!isNaN(hal) && hal > 0) {
                    biaya = biaya * hal;
                }
            }
        }
      }

      if (fin.kali_jumlah_pesan) {
        biaya = biaya * currentQty;
      }
      total += biaya;
    });
    return total;
  }, [selectedFinishing, hargaSatuProdukFull, effectiveQtyForTier, currentQty, sku?.tipe_kalkulasi, selectedOptions]);

  const totalHargaProdukUtama = useMemo(() => hargaSatuProdukFull * currentQty, [hargaSatuProdukFull, currentQty]);
  const totalProduk = useMemo(() => totalHargaProdukUtama + totalFinishing, [totalHargaProdukUtama, totalFinishing]);

  const slaPrice = 0; 
  const totalPrice = totalProduk + slaPrice;

  const groupedAddons = useMemo(() => {
    const groups: Record<string, OpsiFinishing[]> = {};
    sku?.opsi_finishing?.forEach((fin) => {
      if (!groups[fin.kategori_finishing]) groups[fin.kategori_finishing] = [];
      const { harga, tipe } = getActiveFinishingPrice(fin, effectiveQtyForTier);
      groups[fin.kategori_finishing].push({ ...fin, harga_tambahan: harga, tipe: tipe as "nominal" | "persen" });
    });
    return groups;
  }, [sku, effectiveQtyForTier]); 

  const minimumQty = useMemo(() => {
    let min = sku?.minimum_pesan || 1; 
    Object.values(selectedFinishing).forEach((fin) => {
      if (fin && fin.minimum_pesan > min) min = fin.minimum_pesan;
    });
    return min;
  }, [selectedFinishing, sku]);

  const displayImages = useMemo(() => {
    if (sku?.gambar && Array.isArray(sku.gambar) && sku.gambar.length > 0) {
      return sku.gambar.map((img: string) => {
        if (img.startsWith('http')) return img;
        return `${API_URL}/storage/${img}`;
      });
    }

    if (itemDetail?.gambar_urls && itemDetail.gambar_urls.length > 0) {
      return itemDetail.gambar_urls;
    }
    return [];
  }, [sku?.gambar, itemDetail?.gambar_urls]);

  useEffect(() => {
    let changed = false;
    const newOptions = { ...selectedOptions };

    fieldsTambahan.forEach(field => {
      const currentSelected = newOptions[field.name];
      const isStillValid = field.options.some(opt => opt.value === currentSelected);
      
      if (!isStillValid && field.options.length > 0) {
         newOptions[field.name] = field.options[0].value;
         changed = true;
      }
    });

    if (changed) {
      setSelectedOptions(newOptions);
    }
  }, [fieldsTambahan]);

  const handleAttributeChange = (name: string, value: string) => {
    if (groupedAddons[name]) {
      const originalFin = sku?.opsi_finishing?.find(f => String(f.id_sku_finishing) === String(value)) || null;
      setSelectedFinishing((prev) => { return { ...prev, [name]: originalFin }; });
      return;
    }
    
    if (name === "qty") {
      const cleanValue = value.replace(/\D/g, ""); 
      const numericValue = parseInt(cleanValue, 10);
      
      if (isNaN(numericValue)) {
        setSelectedOptions((prev) => ({ ...prev, qty: "" }));
        return;
      }

      setSelectedOptions((prev) => ({ ...prev, qty: String(numericValue) }));
      return;
    }
    
    setSelectedOptions((prev) => ({ ...prev, [name]: value }));
  };

  const currentQtyText = selectedOptions['qty'] ?? String(minimumQty);
  const qtyInputWidthCh = Math.max(2, String(currentQtyText).length);

  const handleQtyBlur = (rawValue: string) => {
    const cleaned = rawValue.replace(/\D/g, "").replace(/^0+/, "");
    const parsed = parseInt(cleaned, 10);

    if (isNaN(parsed) || parsed < minimumQty) {
      handleAttributeChange('qty', String(minimumQty));
      return;
    }

    handleAttributeChange('qty', String(parsed));
  };

  const handleBlurValidation = (e: React.FocusEvent<HTMLDivElement>) => {
    setSelectedOptions((prev) => {
      const currentVal = prev.qty;
      if (currentVal === "") return { ...prev, qty: String(minimumQty) };
      
      let parsed = parseInt(currentVal, 10);
      if (isNaN(parsed) || parsed < minimumQty) {
          parsed = minimumQty;
      }

      if (kelipatanOrder > 1 && parsed % kelipatanOrder !== 0) {
          parsed = Math.ceil(parsed / kelipatanOrder) * kelipatanOrder;
      }

      if (String(parsed) !== currentVal) return { ...prev, qty: String(parsed) };
      return prev;
    });
  };

  const handleAddToCart = async () => {
    if (isLoggedIn === false || (isLoggedIn === undefined && !activeRoleId)) {
      setPopup({ isOpen: true, title: "Perlu Login", message: "Silakan login terlebih dahulu untuk melanjutkan pesanan.", type: "warning", link: '/login' });
      return;
    }

    if (!idAlamatUtama) {
      setPopup({ isOpen: true, title: "Alamat Kosong", message: "Silakan tambahkan alamat pengiriman di menu Profil terlebih dahulu sebelum memesan.", type: "warning", link: '/profil/alamat/tambah' });
      return;
    }

    if (!sku) return;

    if (sku.tipe_kalkulasi === 'cetak_buku' && (!selectedOptions.jumlah_halaman || jumlahHalaman < 1)) {
      setPopup({ isOpen: true, title: "Data Tidak Lengkap", message: "Harap isi Jumlah Halaman buku minimal 1 lembar.", type: "warning" });
      return;
    }

    if (fileDesain.tipe_file === "upload" && !fileDesain.file) {
      setPopup({ isOpen: true, title: "File Desain Wajib!", message: "Anda wajib mengunggah file desain untuk melanjutkan pesanan.", type: "warning" });
      return;
    }
    if (fileDesain.tipe_file === "link" && !fileDesain.link_file) {
      setPopup({ isOpen: true, title: "Link Desain Wajib!", message: "Anda wajib memasukkan link Google Drive/Cloud desain pesanan Anda.", type: "warning" });
      return;
    }
    if (fileDesain.tipe_file === "upload" && fileDesain.file) {
      const allowedExtensions = ['jpg', 'jpeg', 'png', 'tif', 'tiff'];
      const fileName = fileDesain.file.name.toLowerCase();
      const fileExt = fileName.split('.').pop() || '';

      if (!allowedExtensions.includes(fileExt)) {
        setPopup({ isOpen: true, title: "Format File Ditolak!", message: "Sistem upload langsung hanya untuk format JPG, JPEG, PNG, dan TIF. Untuk format lain (CDR, PSD, PDF, dsb) wajib dikirim melalui Opsi Link Drive atau Email.", type: "warning" });
        return;
      }

      const MAX_FILE_SIZE = 200 * 1024 * 1024;
      if (fileDesain.file.size > MAX_FILE_SIZE) {
        setPopup({ isOpen: true, title: "File Terlalu Besar!", message: "Maksimal ukuran file untuk di-upload langsung adalah 200MB. Silakan gunakan opsi pengiriman via Link Drive.", type: "warning" });
        return;
      }
    }

    setCartLoading(true);

    try {
      let finalCartQty = Math.max(currentQty, minimumQty);
      if (kelipatanOrder > 1 && finalCartQty % kelipatanOrder !== 0) {
          finalCartQty = Math.ceil(finalCartQty / kelipatanOrder) * kelipatanOrder;
      }
      
      let finalEffectiveCartQty = finalCartQty;
      if (sku.tipe_kalkulasi === 'cetak_meteran') {
          const luas = parseFloat(selectedOptions['Luas Dihargai (m2)']);
          if (!isNaN(luas) && luas > 0) finalEffectiveCartQty *= luas;
      }

      const finishings = Object.values(selectedFinishing)
        .filter((fin): fin is OpsiFinishing => fin !== null)
        .map((fin) => {
          let { harga, tipe } = getActiveFinishingPrice(fin, finalEffectiveCartQty);
          
          const isKaliDimensi = fin.kali_dimensi === true || String(fin.kali_dimensi) === '1';

          if (isKaliDimensi && tipe === 'nominal') {
              if (sku.tipe_kalkulasi === 'cetak_meteran') {
                 const luas = parseFloat(selectedOptions['Luas Dihargai (m2)']);
                 if (!isNaN(luas) && luas > 0) {
                     harga = harga * luas;
                 }
              } else if (sku.tipe_kalkulasi === 'cetak_buku') {
                 const hal = parseInt(selectedOptions['jumlah_halaman'], 10);
                 if (!isNaN(hal) && hal > 0) {
                     harga = harga * hal;
                 }
              }
          }

          return {
            id_sku_finishing: fin.id_sku_finishing,
            kategori_finishing: fin.kategori_finishing,
            nama_finishing_snapshot: fin.nama_pilihan,
            harga_finishing_snapshot: harga,
            tipe: tipe,
            kali_jumlah_pesan: fin.kali_jumlah_pesan ? 1 : 0
          };
        });

      const rincianDiskon: RincianDiskonAPI[] = [];
      if (diskonGrosirPerPcs > 0) {
        rincianDiskon.push({ nama: `Harga Grosir Qty ${currentQty}`, nominal: diskonGrosirPerPcs });
      }
      if (diskonMemberPerPcs > 0 && activeDiscount) {
        rincianDiskon.push({ nama: activeDiscount.tipe === 'persen' ? `Diskon Member (${activeDiscount.nilai}%)` : `Diskon Member (Nominal)`, nominal: diskonMemberPerPcs });
      }

      const atributCustom: Record<string, CustomAttributeValue> = {};
      
      if (sku.tipe_kalkulasi === 'cetak_buku') {
        atributCustom['Jumlah Halaman'] = jumlahHalaman;
      } else if (sku.tipe_kalkulasi === 'cetak_meteran') {
        ['Panjang', 'Lebar', 'Luas Murni (m2)', 'Lebar Bahan Dihitung', 'Luas Dihargai (m2)'].forEach(key => {
          if (selectedOptions[key] !== undefined) atributCustom[key] = selectedOptions[key];
        });
        if (!atributCustom['Luas Dihargai (m2)']) atributCustom['Luas Dihargai (m2)'] = 1;
      }

      const finalPengerjaanStr = activeTierObj ? activeTierObj.pengerjaan : (selectedPengerjaanTitle || "Reguler");

      const result = await addCart(idAlamatUtama, [
          {
            id_sku: sku.id_sku,
            jumlah: finalCartQty,
            nama_produk_snapshot: sku.nama_sku,
            harga_satuan_snapshot: hargaSatuanNet,
            harga_dasar_awal_snapshot: hargaDasarSlaQtySatu, 
            total_diskon_snapshot: totalDiskonSatuan,
            rincian_diskon_snapshot: rincianDiskon,
            estimasi_pengerjaan: finalPengerjaanStr,
            harga_pengerjaan_snapshot: slaPrice,
            catatan: selectedOptions.catatan || "",
            atribut_custom_snapshot: Object.keys(atributCustom).length > 0 ? atributCustom : undefined,
            finishings,
            tipe_file: fileDesain.tipe_file,
            file_desain: fileDesain.file || undefined, 
            link_file: fileDesain.link_file,
          },
      ]);
      
      if (result.error) {
        if (result.error.toLowerCase().includes("login") || result.error.toLowerCase().includes("sesi")) {
          setPopup({ isOpen: true, title: "Perlu Login", message: "Silakan login terlebih dahulu.", type: "warning", link: "/login" });
          return;
        }
        throw new Error(result.error);
      }

      setPopup({ isOpen: true, title: "Berhasil!", message: "Produk berhasil dimasukkan ke keranjang.", type: "success" });

    } catch (err) {
      setPopup({ isOpen: true, title: "Gagal", message: err instanceof Error ? err.message : "Terjadi kesalahan sistem.", type: "error" });
    } finally {
      setCartLoading(false);
    }
  };

  // 👇 FUNGSI RENDER TOOLTIP RINCIAN HARGA (PERHITUNGAN PERSENTASE SUDAH FIX) 👇
  const renderTooltipHarga = () => {
    let totalSatuan = hargaSatuProdukFull;

    return (
      <div className="dropdown dropdown-end dropdown-hover z-50">
        <div tabIndex={0} role="button" className="flex items-center justify-center btn btn-circle btn-ghost btn-xs text-base-content/50 hover:text-primary hover:bg-base-200 ml-1.5 min-h-0 w-5 h-5">
          <HelpCircle size={14} />
        </div>
        <div tabIndex={0} className="dropdown-content p-4 shadow-2xl bg-base-100 rounded-xl w-64 border border-base-content/10 text-xs font-normal normal-case mt-1 cursor-default">
          <div className="font-black text-[10px] uppercase opacity-50 mb-2 border-b border-base-content/10 pb-1">
            Rincian Harga Satuan
          </div>
          
          <div className="flex justify-between py-1">
            <span className="opacity-70">Harga Dasar</span>
            <span className="font-bold">Rp {hargaSatuProdukFull.toLocaleString("id-ID")}</span>
          </div>

          {Object.values(selectedFinishing).map(fin => {
            if (!fin) return null;
            const { harga, tipe } = getActiveFinishingPrice(fin, effectiveQtyForTier);
            
            let valRp = 0;
            // KONVERSI PERSENTASE KE RUPIAH KHUSUS DI TOOLTIP
            if (tipe === 'persen') {
              valRp = hargaSatuProdukFull * (harga / 100);
            } else {
              valRp = harga;
              const isKaliDimensi = fin.kali_dimensi === true || String(fin.kali_dimensi) === '1';
              if (isKaliDimensi) {
                if (sku?.tipe_kalkulasi === 'cetak_meteran') {
                  const luas = parseFloat(selectedOptions['Luas Dihargai (m2)']);
                  if (!isNaN(luas) && luas > 0) valRp *= luas;
                } else if (sku?.tipe_kalkulasi === 'cetak_buku') {
                  const hal = parseInt(selectedOptions['jumlah_halaman'], 10);
                  if (!isNaN(hal) && hal > 0) valRp *= hal;
                }
              }
            }

            totalSatuan += valRp;

            return (
              <div key={fin.id_sku_finishing} className="flex justify-between py-1">
                <span className="pr-2 truncate opacity-70 max-w-35">{fin.nama_pilihan}</span>
                <span className="shrink-0 font-bold">Rp {valRp.toLocaleString("id-ID")}</span>
              </div>
            );
          })}

          <div className="flex justify-between pt-1 mt-1 font-black border-t border-base-content/10 text-primary">
            <span>Total Satuan</span>
            <span>Rp {totalSatuan.toLocaleString("id-ID")}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <main className="min-h-screen px-4 py-6 relative bg-base-200 md:px-8 pb-40 lg:pb-12">
      <AlertPopup 
        isOpen={popup.isOpen} type={popup.type} title={popup.title} message={popup.message}
        autoClose={popup.type === "success" ? 3000 : undefined} 
        onCancel={() => setPopup({ ...popup, isOpen: false })}
        onConfirm={popup.link ? () => router.push(popup.link!) : undefined} 
      />

      <div className="grid max-w-7xl grid-cols-1 gap-8 mx-auto mt-2 lg:grid-cols-4">
        <div className="space-y-6 lg:col-span-3">
          <div className="grid grid-cols-1 p-6 border shadow-sm md:grid-cols-2 gap-8 bg-base-100 rounded-2xl border-base-content/5">

            

<ProductCarousel images={displayImages} name={sku?.nama_sku || itemDetail?.nama_produk || "Produk"} />
            
            <div className="flex flex-col">
              <h1 className="mb-6 text-3xl font-black tracking-tighter uppercase">{itemDetail?.nama_produk}</h1>
              
              <div className="space-y-6">
                
                <div className="space-y-2">
                  <div className="text-[10px] font-black uppercase tracking-widest opacity-40 flex items-center gap-1">
                    <Info size={12}/> Info & Deskripsi Produk
                  </div>
                  <div className="p-4 space-y-3 text-xs leading-relaxed border bg-base-200/50 rounded-xl border-base-content/5">
                    <div>
                      <span className="opacity-60">Kategori:</span> <span className="font-bold text-base-content">{itemDetail?.kategori?.nama_kategori || "Lainnya"}</span> <br/>
                    </div>
                    <div className="pt-2 border-t border-base-content/10">
                      <p className="font-black uppercase text-[10px] tracking-tight opacity-50 mb-1">Deskripsi Cetak:</p>
                      <p className="opacity-80 text-justify whitespace-pre-wrap">
                        {sku?.deskripsi || "Percetakan modern dengan hasil tajam dan presisi tinggi untuk kebutuhan bisnis Anda. Pastikan desain Anda dalam resolusi tinggi untuk hasil maksimal."}
                      </p>
                    </div>
                  </div>
                </div>

                {activeHargaTiers && activeHargaTiers.length > 0 && (
                  <>
                    <div className="space-y-3">
                      <p className="text-[10px] font-black uppercase tracking-widest opacity-40 flex justify-between">
                         <span>Daftar Harga Grosir</span>
                      </p>
                      <div className="overflow-hidden border border-base-content/10 rounded-xl">
                        <table className="w-full table table-xs bg-base-100">
                          <thead className="bg-base-200/50">
                            <tr>
                              <th className="py-3 font-black uppercase">Jumlah ({sku?.satuan || "pcs"})</th>
                              <th className="py-3 font-black text-right uppercase">Harga Satuan</th>
                            </tr>
                          </thead>
                          <tbody className="font-bold">
                            {activeHargaTiers.map((rule, idx) => {
                              let qtyLabel = "";
                              const satuanLabel = sku?.satuan || "pcs";

                              if (rule.max === 0 || rule.max === null || String(rule.max) === "") {
                                qtyLabel = `≥ ${rule.min} ${satuanLabel}`; 
                              } else if (Number(rule.min) === Number(rule.max)) {
                                qtyLabel = `${rule.min} ${satuanLabel}`; 
                              } else {
                                qtyLabel = `${rule.min} - ${rule.max} ${satuanLabel}`; 
                              }

                              const isActive = activeTierObj && Number(rule.min) === Number(activeTierObj.min);

                              return (
                                <tr key={idx} className={isActive ? "bg-primary/10 text-primary" : ""}>
                                  <td className="py-3">
                                    <div className="flex flex-col">
                                      <span>{qtyLabel}</span>
                                      <span className="text-[9px] opacity-50 uppercase tracking-widest font-normal">{rule.pengerjaan}</span>
                                    </div>
                                  </td>
                                  <td className="py-3 text-right">Rp {Number(rule.nilai).toLocaleString("id-ID")}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                    <div className="my-0 divider opacity-5"></div>
                  </>
                )}

                <div className="space-y-4">
                  <p className="text-[10px] font-black uppercase tracking-widest opacity-40">Konfigurasi Pesanan</p>
                  
                  <div 
                    className="p-4 space-y-4 border bg-base-200/30 rounded-2xl border-base-content/5"
                    onBlur={handleBlurValidation}
                  >
                    <FormPesan 
                      fieldsUtama={fieldsUtama} 
                      fieldsTambahan={fieldsTambahan}
                      values={selectedOptions} 
                      selectedFinishing={selectedFinishing}
                      groupedAddons={groupedAddons} 
                      onValueChange={handleAttributeChange} 
                      minimumQty={minimumQty}
                      kelipatanQty={kelipatanOrder}
                      tipeKalkulasi={sku?.tipe_kalkulasi || "standard"}
                      hargaTambahanDimensi={currentTierPrice}
                    />
                  </div>
                </div>

                {availablePengerjaan.length > 0 && (
                  <div className="space-y-4">
                    <p className="text-[10px] font-black uppercase tracking-widest opacity-40">Estimasi / SLA Pengerjaan</p>
                    <div className="flex flex-col gap-3 p-4 border bg-base-200/30 rounded-2xl border-base-content/5">
                      {availablePengerjaan.map((p, idx) => {
                        return (
                          <label
                            key={idx}
                            className={`flex items-center justify-between p-3 md:p-4 border rounded-xl cursor-pointer transition-all ${
                              selectedPengerjaanTitle === p
                                ? "border-primary bg-primary/5 shadow-sm"
                                : "border-base-content/10 hover:border-base-content/30"
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <input
                                type="radio"
                                name="pengerjaan"
                                className="radio radio-primary radio-sm"
                                checked={selectedPengerjaanTitle === p}
                                onChange={() => setSelectedPengerjaanTitle(p)}
                              />
                              <div className="flex flex-col">
                                <span className="flex items-center gap-2 text-sm font-bold">
                                  <Clock size={14} className={selectedPengerjaanTitle === p ? "text-primary" : "opacity-50"} />
                                  {p}
                                </span>
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* TOMBOL TAMBAH KERANJANG DESKTOP (FULL WIDTH SEJAJAR FORM) */}
                <div className="hidden lg:block pt-2">
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    disabled={cartLoading || !sku}
                    className="w-full btn btn-primary rounded-xl font-black tracking-wider uppercase shadow-md"
                  >
                    {cartLoading ? (
                      <span className="loading loading-spinner loading-xs"></span>
                    ) : (
                      <>
                        <ShoppingBag size={16} />
                        <span>Tambah Keranjang</span>
                      </>
                    )}
                  </button>
                </div>

                {/* FILE UPLOAD KHUSUS MOBILE (Hanya muncul di layar kecil / lg:hidden) */}
                <div className="block lg:hidden space-y-2">
                  <FileUpload variant="minimal" onChange={setFileDesain} />
                  <div className="flex items-start gap-1.5 text-warning/90 text-[10px] font-bold leading-tight px-1">
                    <Info size={14} className="shrink-0 mt-0.5" />
                    <p>
                      Lampiran file <b>wajib diisi</b>. Format upload langsung hanya <b>JPG, JPEG, PNG, TIF</b> (Max 200MB). 
                      Untuk format mentahan seperti PDF, CDR, PSD, AI, harap pilih opsi pengiriman via <b>Link Drive</b> atau <b>Email</b>.
                    </p>
                  </div>
                </div>

              </div>
            </div>
          </div>
          
          <ProductRow title="Produk Serupa" data={recommendations} activeRoleId={activeRoleId} />
        </div>

        {/* DESKTOP VIEW SUMMARY (SIDEBAR) */}
        <div className="hidden lg:block">
          <div className="sticky space-y-4 top-24">
            <div className="p-6 border shadow-sm card bg-base-100 rounded-2xl border-base-content/10">
             <h3 className="text-[10px] font-black uppercase opacity-40 mb-4 flex items-center gap-2"><CreditCard size={14}/> Ringkasan</h3>
             <div className="space-y-3 text-xs font-bold uppercase">
                <div className="flex items-center justify-between">
                  <span className="flex flex-col opacity-60">
                    <span className="flex items-center">
                      Harga ({currentQty} {sku?.satuan || (sku?.tipe_kalkulasi === 'cetak_buku' ? 'buku' : 'pcs')})
                      {renderTooltipHarga()}
                    </span>
                    {sku?.tipe_kalkulasi === 'cetak_buku' && (
                        <span className="text-[9px] lowercase opacity-70">@ {jumlahHalaman} lbr x {sisiCetakMultiplier} sisi</span>
                    )}
                    {sku?.tipe_kalkulasi === 'cetak_meteran' && (
                        <span className="text-[9px] lowercase opacity-70">ukuran: {selectedOptions['Luas Dihargai (m2)'] || 1} m²</span>
                    )}
                  </span>
                  <div className="flex items-center text-right">
                     {hargaDasarFullUI > hargaSatuProdukFull && (
                        <span className="line-through text-error opacity-70 text-[10px] mr-1.5">Rp {hargaDasarFullUI.toLocaleString("id-ID")}</span>
                     )}
                     <span>Rp {hargaSatuProdukFull.toLocaleString("id-ID")}</span>
                  </div>
                </div>

                {activeDiscount && (
                  <div className="flex justify-end">
                    <span className="text-[9px] font-black uppercase tracking-widest text-success bg-success/10 px-2 py-0.5 rounded">
                        ✨ Diskon Member {activeDiscount.tipe === 'persen' ? `${activeDiscount.nilai}%` : `Rp ${Number(activeDiscount.nilai).toLocaleString("id-ID")}`}
                    </span>
                  </div>
                )}

                {totalFinishing > 0 && (
                  <div className="flex items-center justify-between mt-2 text-primary">
                    <span className="opacity-60">Jasa Tambahan</span>
                    <span>+ Rp {totalFinishing.toLocaleString("id-ID")}</span>
                  </div>
                )}

                {selectedPengerjaanTitle && (
                  <div className="flex items-center justify-between mt-2 text-base-content">
                    <span className="opacity-60 flex items-center gap-1.5"><Clock size={12}/> Estimasi Waktu</span>
                    <span className="font-black tracking-widest text-warning">
                         {activeTierObj ? activeTierObj.pengerjaan : selectedPengerjaanTitle}
                    </span>
                  </div>
                )}
                
                <div className="my-1 opacity-10 divider"></div>
                <div className="flex flex-col items-end pt-1">
                     <p className="text-[10px] opacity-40 mb-1">Total Estimasi</p>
                     <p className="text-2xl font-black tracking-tighter text-primary">Rp {totalPrice.toLocaleString("id-ID")}</p>
                </div>
             </div>
            </div>
            
            {/* FILE UPLOAD KHUSUS DESKTOP (Di dalam Sidebar) */}
            <div className="space-y-2">
              <FileUpload onChange={setFileDesain} />
              <div className="flex items-start gap-1.5 text-warning/90 text-[10px] font-bold leading-tight px-1">
                <Info size={14} className="shrink-0 mt-0.5" />
                <p>
                  Lampiran file <b>wajib diisi</b>. Format upload langsung hanya <b>JPG, JPEG, PNG, TIF</b> (Max 200MB). 
                  Untuk format mentahan seperti PDF, CDR, PSD, AI, harap pilih opsi pengiriman via <b>Link Drive</b> atau <b>Email</b>.
                </p>
              </div>
            </div>
            
            <div className="shadow-xl card bg-primary text-primary-content shadow-primary/20 rounded-2xl">
              <div className="gap-4 p-6 card-body">
                <h3 className="flex items-center gap-2 text-sm font-bold uppercase underline underline-offset-4">
                  <Award size={20}/> LAYANAN TERBAIK
                </h3>
                <div className="space-y-4 text-sm leading-tight">
                  <BenefitItem icon={<CheckCircle size={18} className="text-black"/>} title="CETAK ONLINE" desc="Mudah & praktis dari rumah." />
                  <BenefitItem icon={<Truck size={18} className="text-black"/>} title="PENGIRIMAN CEPAT" desc="Ekspedisi terpercaya." />
                  <BenefitItem icon={<ShieldCheck size={18} className="text-black"/>} title="JAMINAN KUALITAS" desc="QC ketat sebelum dikirim." />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR (FIXED) */}
      <div className="fixed bottom-0 left-0 right-0 z-40 block bg-base-100 border-t border-base-content/10 p-3 shadow-lg lg:hidden">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2.5">

          <div className="flex items-center gap-2 min-w-0">
            <div className="flex items-center border border-base-content/20 rounded-xl overflow-hidden bg-base-200/50 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const currentQty = parseInt(selectedOptions['qty'] || String(minimumQty), 10);
                  const step = kelipatanOrder > 0 ? kelipatanOrder : 1;
                  const newQty = Math.max(minimumQty, currentQty - step);
                  handleAttributeChange('qty', String(newQty));
                }}
                className="px-2.5 py-2 text-xs font-bold hover:bg-base-300 transition-colors"
              >
                -
              </button>

              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                aria-label="Jumlah Pesan"
                value={currentQtyText}
                onChange={(e) => {
                  const cleanValue = e.target.value.replace(/\D/g, "");
                  setSelectedOptions((prev) => ({ ...prev, qty: cleanValue }));
                }}
                onBlur={(e) => handleQtyBlur(e.target.value)}
                style={{ width: `${qtyInputWidthCh + 1.2}ch` }}
                className="min-w-8 max-w-28 px-1.5 py-2 text-xs font-black text-center bg-transparent focus:outline-none focus:bg-base-100 transition-all"
              />

              <button
                type="button"
                onClick={() => {
                  const currentQty = parseInt(selectedOptions['qty'] || String(minimumQty), 10);
                  const step = kelipatanOrder > 0 ? kelipatanOrder : 1;
                  const newQty = currentQty + step;
                  handleAttributeChange('qty', String(newQty));
                }}
                className="px-2.5 py-2 text-xs font-bold hover:bg-base-300 transition-colors"
              >
                +
              </button>
            </div>

            <div className="flex flex-col min-w-0">
              <span className="text-[9px] font-black uppercase opacity-50 truncate">Total Estimasi</span>
              <span className="text-sm font-black tracking-tight text-primary truncate">
                Rp {totalPrice.toLocaleString("id-ID")}
              </span>
            </div>
          </div>

          <button
            onClick={handleAddToCart}
            disabled={cartLoading || !sku}
            className="btn btn-primary btn-square btn-md rounded-xl shrink-0 shadow-md"
            title="Tambah Keranjang"
          >
            {cartLoading ? <span className="loading loading-spinner loading-xs"></span> : <ShoppingBag size={20}/>}
          </button>
        </div>
      </div>
    </main>
  );
}

const BenefitItem = ({ icon, title, desc }: { icon: ReactNode; title: string; desc: string }) => (
  <div className="flex gap-3">
    <div className="mt-1">{icon}</div>
    <div>
      <p className="font-black uppercase text-[10px] tracking-tighter leading-none mb-1">{title}</p>
      <p className="opacity-70 text-[9px] font-bold uppercase leading-tight">{desc}</p>
    </div>
  </div>
);