export type ThreatLevel = "HIGH" | "MEDIUM" | "LOW" | "REVIEW";

export interface RawAsteroidInput {
  id: string;
  name: string;
  diameter_m: number;
  velocity_kmh: number;
  miss_km: number;
  magnitude: number;
  diameter_range_m?: [number, number] | null;
  nasa_hazardous: boolean;
  close_approach_date?: string | null;
  nasa_jpl_url?: string | null;
}

export interface ShapleyAttribution {
  baseline: number;
  prediction: number;
  contributions: {
    Size: number;
    Speed: number;
    Distance: number;
  };
}

export interface ArgusReasoning {
  criteria: string[];
  severity: string[];
  drivers: string[];
  verdict: string[];
  energy_mt: number;
}

export interface AsteroidPrediction {
  id: string;
  name: string;
  diameter: number;
  velocity: number;
  miss_distance: number;
  miss_ld: number;
  miss_au: number;
  velocity_kms: number;
  magnitude: number;
  diameter_range_m: [number, number] | null;
  close_approach_date: string | null;
  nasa_jpl_url: string | null;
  ml_risk_score: number;
  threat_level: ThreatLevel;
  prediction: number;
  safe_probability: number;
  hazardous_probability: number;
  nasa_hazardous: boolean;
  final_prediction: string;
  attribution: ShapleyAttribution;
  reasoning: ArgusReasoning;
  percentiles: {
    velocity: number;
    diameter: number;
  };
}

export interface LiveFeedResponse {
  source: "nasa_neows";
  start_date: string;
  end_date: string;
  active_date: string;
  available_dates: string[];
  total_detected: number;
  nasa_hazardous_count: number;
  ml_elevated_count: number;
  results: AsteroidPrediction[];
}

export interface DatasetQueryResponse {
  total_matching: number;
  returned: number;
  date_min: string;
  date_max: string;
  results: AsteroidPrediction[];
}

export interface DatasetOverviewResponse {
  date_min: string;
  date_max: string;
  rows_clean: number;
  unique_asteroids: number;
  hazardous_rate: number;
  recent_dates: Array<{
    date: string;
    total: number;
    hazardous: number;
  }>;
}

export interface HealthResponse {
  ok: boolean;
  worker_ready: boolean;
  nasa_key_configured: boolean;
  model_meta: {
    trained_utc: string;
    sklearn_version: string;
    rows: number;
    asteroids: number;
    hazardous_rate: number;
    note?: string;
  };
}

export interface ArgusConstants {
  LUNAR_DISTANCE_KM: number;
  AU_KM: number;
  PHA_H_MAX: number;
  PHA_MOID_AU: number;
  PHA_MOID_KM: number;
  PHA_MOID_LD: number;
  PHA_DIAMETER_BENCHMARK_M: number;
  ML_FLAG_THRESHOLD: number;
}

export interface MetricsPayload {
  constants: ArgusConstants;
  meta: {
    trained_utc: string;
    sklearn_version: string;
    rows: number;
    asteroids: number;
    hazardous_rate: number;
    rf_params: Record<string, unknown>;
    seed: number;
    note: string;
  };
  data_report: {
    rows_raw: number;
    dropped_legacy_rows: number;
    dropped_invalid_rows: number;
    dropped_duplicate_rows: number;
    asteroids_with_inconsistent_label: number;
    rows_clean: number;
    unique_asteroids: number;
    hazardous_rate: number;
    date_min: string;
    date_max: string;
  };
  holdout: {
    accuracy: number;
    balanced_accuracy: number;
    precision: number;
    recall: number;
    f1: number;
    mcc: number;
    roc_auc: number;
    pr_auc: number;
    brier: number;
    ece: number;
    confusion: [[number, number], [number, number]];
  };
  grouped_cv: Record<string, { mean: number; std: number }>;
  baselines: {
    majority_class: { accuracy: number; recall: number };
    single_pass_pha_rule: {
      accuracy: number;
      precision: number;
      recall: number;
      f1: number;
    };
  };
  operating_points: Array<{
    threshold: number;
    flagged: number;
    precision: number;
    recall: number;
    f1: number;
  }>;
  risk_bands: Record<
    string,
    {
      count: number;
      observed_hazardous_rate: number | null;
      mean_predicted: number | null;
    }
  >;
  feature_importance: Record<string, number>;
}
