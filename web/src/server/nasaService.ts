import { RawAsteroidInput } from "../shared/types.js";

const NASA_NEO_FEED_URL = "https://api.nasa.gov/neo/rest/v1/feed";

interface NasaApproach {
  close_approach_date?: string;
  relative_velocity?: {
    kilometers_per_hour?: string;
  };
  miss_distance?: {
    kilometers?: string;
  };
}

interface NasaNeoObject {
  id: string;
  name: string;
  nasa_jpl_url?: string;
  absolute_magnitude_h?: number;
  is_potentially_hazardous_asteroid?: boolean;
  estimated_diameter?: {
    meters?: {
      estimated_diameter_min?: number;
      estimated_diameter_max?: number;
    };
  };
  close_approach_data?: NasaApproach[];
}

interface NasaFeedResponse {
  near_earth_objects?: Record<string, NasaNeoObject[]>;
  error_message?: string;
  error?: { message?: string };
}

export function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getDefaultDateRange(): { startDate: string; endDate: string } {
  const end = new Date();
  const start = new Date(end.getTime() - 6 * 24 * 60 * 60 * 1000);
  return {
    startDate: formatUtcDate(start),
    endDate: formatUtcDate(end),
  };
}

function mapNasaObject(neo: NasaNeoObject, fallbackDate: string): RawAsteroidInput | null {
  const approach = neo.close_approach_data?.[0];
  const dMin = neo.estimated_diameter?.meters?.estimated_diameter_min;
  const dMax = neo.estimated_diameter?.meters?.estimated_diameter_max;
  const velStr = approach?.relative_velocity?.kilometers_per_hour;
  const missStr = approach?.miss_distance?.kilometers;
  const mag = neo.absolute_magnitude_h;

  if (
    typeof dMin !== "number" ||
    typeof dMax !== "number" ||
    typeof mag !== "number" ||
    !velStr ||
    !missStr
  ) {
    return null;
  }

  const velocityKmh = Number.parseFloat(velStr);
  const missKm = Number.parseFloat(missStr);
  const diameterM = (dMin + dMax) / 2;

  if (![diameterM, velocityKmh, missKm, mag].every((n) => Number.isFinite(n)) || diameterM <= 0 || velocityKmh <= 0 || missKm <= 0) {
    return null;
  }

  return {
    id: String(neo.id),
    name: String(neo.name),
    diameter_m: diameterM,
    velocity_kmh: velocityKmh,
    miss_km: missKm,
    magnitude: mag,
    diameter_range_m: [dMin, dMax],
    nasa_hazardous: Boolean(neo.is_potentially_hazardous_asteroid),
    close_approach_date: approach?.close_approach_date || fallbackDate,
    nasa_jpl_url: neo.nasa_jpl_url || null,
  };
}

export async function fetchNasaNeoFeed(options: {
  apiKey: string;
  startDate?: string;
  endDate?: string;
  mode?: "latest_day" | "all_days";
}): Promise<{
  startDate: string;
  endDate: string;
  activeDate: string;
  availableDates: string[];
  items: RawAsteroidInput[];
}> {
  const defaults = getDefaultDateRange();
  const startDate = options.startDate || defaults.startDate;
  const endDate = options.endDate || defaults.endDate;
  const mode = options.mode || "latest_day";

  const url = new URL(NASA_NEO_FEED_URL);
  url.searchParams.set("start_date", startDate);
  url.searchParams.set("end_date", endDate);
  url.searchParams.set("api_key", options.apiKey);

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(25_000),
  });

  if (!response.ok) {
    let reason = `NASA API returned HTTP ${response.status}`;
    try {
      const errBody = (await response.json()) as NasaFeedResponse;
      const msg = errBody.error_message || errBody.error?.message;
      if (msg) reason = `${reason}: ${msg}`;
    } catch {
      // ignore json parse failure
    }
    throw new Error(reason);
  }

  const data = (await response.json()) as NasaFeedResponse;
  const neoByDate = data.near_earth_objects || {};
  const availableDates = Object.keys(neoByDate)
    .filter((d) => Array.isArray(neoByDate[d]) && neoByDate[d].length > 0)
    .sort((a, b) => b.localeCompare(a));

  if (availableDates.length === 0) {
    throw new Error(`No NASA asteroid data found between ${startDate} and ${endDate}.`);
  }

  const activeDate = availableDates[0];
  const selectedDates = mode === "all_days" ? availableDates : [activeDate];

  const items: RawAsteroidInput[] = [];
  for (const dateStr of selectedDates) {
    for (const neo of neoByDate[dateStr] || []) {
      const mapped = mapNasaObject(neo, dateStr);
      if (mapped) items.push(mapped);
    }
  }

  if (items.length === 0) {
    throw new Error("NASA returned approaches, but none contained complete physical telemetry.");
  }

  return {
    startDate,
    endDate,
    activeDate: mode === "all_days" ? `${startDate} → ${endDate}` : activeDate,
    availableDates,
    items,
  };
}
