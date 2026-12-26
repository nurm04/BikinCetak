"use server";

import redis from "@/lib/redis";
import { slugify } from "@/lib/utils";

export interface ShippingCityItem {
  city_id: string;
  province_id: string;
  province: string;
  type: string;
  city_name: string;
  slug: string;
}

const CITIES_CACHE_KEY = "bikincetak:shipping:all_cities_v1";
const CITIES_TTL_SECONDS = 86400; // 24 jam
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

function normalizeApiResponse(responsePayload: unknown): Record<string, unknown>[] {
  if (Array.isArray(responsePayload)) {
    return responsePayload as Record<string, unknown>[];
  }
  if (responsePayload && typeof responsePayload === "object") {
    const payload = responsePayload as Record<string, unknown>;
    if (Array.isArray(payload.data)) {
      return payload.data as Record<string, unknown>[];
    }
    if (
      payload.rajaongkir &&
      typeof payload.rajaongkir === "object" &&
      Array.isArray((payload.rajaongkir as Record<string, unknown>).results)
    ) {
      return (payload.rajaongkir as Record<string, unknown>).results as Record<string, unknown>[];
    }
    if (Array.isArray(payload.results)) {
      return payload.results as Record<string, unknown>[];
    }
  }
  return [];
}

export async function getAllShippingCitiesCached(): Promise<ShippingCityItem[]> {
  try {
    const cached = await redis.get(CITIES_CACHE_KEY).catch(() => null);
    if (cached) {
      const parsed = JSON.parse(cached) as ShippingCityItem[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // lanjut fetch
  }

  try {
    const provRes = await fetch(`${API_URL}/api/shipping/provinces`, {
      cache: "force-cache",
    });
    if (!provRes.ok) return [];
    const provJson: unknown = await provRes.json();
    const provinces = normalizeApiResponse(provJson);

    const cityNested = await Promise.all(
      provinces.map(async (prov) => {
        const provId = String(prov.province_id || prov.id || "");
        if (!provId) return [];

        const cityRes = await fetch(`${API_URL}/api/shipping/cities/${provId}`, {
          cache: "force-cache",
        });
        if (!cityRes.ok) return [];
        const cityJson: unknown = await cityRes.json();
        const citiesData = normalizeApiResponse(cityJson);

        return citiesData.map((c) => {
          const cityName = String(c.city_name || c.name || "").trim();
          const cityType = String(c.type || "").trim();
          return {
            city_id: String(c.city_id || c.id || ""),
            province_id: String(c.province_id || provId),
            province: String(c.province || prov.province || prov.name || "").trim(),
            type: cityType,
            city_name: cityName,
            slug: slugify(cityName),
          };
        });
      })
    );

    const deduped = new Map<string, ShippingCityItem>();
    for (const item of cityNested.flat()) {
      if (!item.city_name || !item.slug) continue;
      if (!deduped.has(item.slug)) {
        deduped.set(item.slug, item);
      }
    }

    const result = Array.from(deduped.values()).sort((a, b) =>
      a.city_name.localeCompare(b.city_name, "id")
    );

    if (result.length > 0) {
      await redis
        .set(CITIES_CACHE_KEY, JSON.stringify(result), "EX", CITIES_TTL_SECONDS)
        .catch(() => null);
    }

    return result;
  } catch {
    return [];
  }
}