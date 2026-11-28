import StoreTvDisplay, { DisplayProductItem } from "@/components/shared/StoreTvDisplay";
import { getItems } from "@/services/itemService";
import { getUserProfile } from "@/services/userService";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Display TV Toko | Bikin Cetak",
  description: "Halaman display produk dan promo Bikin Cetak untuk monitor / TV toko.",
};

const DEFAULT_IMAGE = [
  "https://admin.bikincetak.co.id/storage/img_web/logobikincetak.ico",
];

export default async function DisplayPage() {
  const items = await getItems();
  const { data: userProfile } = await getUserProfile();
  const activeRoleId = userProfile?.customer?.id_role_customer || null;

  const displayProducts: DisplayProductItem[] = items
    .filter((item) => item.is_active !== 0 && item.id_produk !== "PRD-0001")
    .sort((a, b) => (a.urutan ?? 999) - (b.urutan ?? 999))
    .map((item) => ({
      id: item.id_produk,
      name: item.nama_produk,
      categoryName: item.kategori?.nama_kategori || "Produk",
      image:
        item.gambar_urls && item.gambar_urls.length > 0
          ? item.gambar_urls
          : DEFAULT_IMAGE,
      harga_mulai_dari: item.harga_mulai_dari,
      diskon_roles: item.diskon_roles,
    }));

  return (
    <StoreTvDisplay products={displayProducts} activeRoleId={activeRoleId} />
  );
}