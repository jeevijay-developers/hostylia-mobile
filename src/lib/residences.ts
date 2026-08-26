import { supabase } from "@/lib/supabase";

export type ResidenceHit = {
  id: string;
  name: string;
  city: string | null;
  slug: string | null;
};

const PUBLIC_RESIDENCES_URL = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/storage/v1/object/public/public-directory/residences.json`;

let cachedResidences: ResidenceHit[] | null = null;
let cacheLoadedAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

async function loadPublicResidencesCatalog(): Promise<ResidenceHit[]> {
  const now = Date.now();
  if (cachedResidences && now - cacheLoadedAt < CACHE_TTL_MS) {
    return cachedResidences;
  }

  const res = await fetch(PUBLIC_RESIDENCES_URL);
  if (!res.ok) return cachedResidences ?? [];
  const data = (await res.json()) as ResidenceHit[];
  cachedResidences = Array.isArray(data) ? data : [];
  cacheLoadedAt = now;
  return cachedResidences;
}

function filterResidences(all: ResidenceHit[], query: string, limit: number) {
  const q = query.trim().toLowerCase();
  const matched =
    q.length === 0
      ? all
      : all.filter((r) => {
          const hay = `${r.name} ${r.city ?? ""} ${r.slug ?? ""}`.toLowerCase();
          return hay.includes(q);
        });
  return matched.slice(0, limit);
}

/**
 * Search ACTIVE registered residences for signup autocomplete.
 * Prefers SECURITY DEFINER RPC; falls back to the public residences catalog
 * (needed while anon RLS blocks direct `properties` reads).
 */
export async function searchRegisteredResidences(
  query: string,
  limit = 8,
): Promise<ResidenceHit[]> {
  const q = query.trim();

  const { data, error } = await supabase.rpc("search_public_properties", {
    search_query: q,
    result_limit: limit,
  });

  if (!error && Array.isArray(data)) {
    return data as ResidenceHit[];
  }

  try {
    const all = await loadPublicResidencesCatalog();
    return filterResidences(all, q, limit);
  } catch {
    return [];
  }
}
