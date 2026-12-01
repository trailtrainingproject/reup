export interface RacePlanSector {
  sector: string;
  distanceKm: string;
  segmentDistanceKm: number;
  elevationGain: number;
  elevationLoss: number;
  estimatedMinutes: number;
  estimatedTimeFormatted: string;
  cumulativeTimeFormatted: string;
  terrain: string;
  targetPace: string;
  heartRateZone: string;
  carbsTarget: string;
  totalCarbsGrams: number;
  hydration: string;
  nutritionTips: string;
}

export interface PreRaceNutrition {
  dayMinus3: string;
  dayMinus2: string;
  dayMinus1: string;
  raceMorning: string;
}

export interface WeatherEstimate {
  tempMin: string;
  tempMax: string;
  condition: string;
  humidity: string;
  wind: string;
}

export interface AthleteMetrics {
  weeklyKm: string;
  weeklyHours: string;
  weeklyDPlus: string;
  lthr: string;
  lt1Hr?: string;
  lt2Hr?: string;
  flatPace: string;
  uphillPace: string;
  downhillPace: string;
}

export interface GearChecklistItem {
  id: string;
  item: string;
  checked: boolean;
}

export interface DropBagItem {
  id: string;
  km: number;
  stationName: string;
  itemsToLeave: string;
}

export interface PostRaceReview {
  actualTotalTime: string;
  stomachRating: number; // 1 a 5
  legsRating: number;    // 1 a 5
  pacingRating: number;  // 1 a 5
  notes: string;
}

export interface Race {
  id: string;
  name: string;
  date: string;
  location: string;
  distance: number;
  elevation: number;
  checkpointKms?: number[];
  estimatedTotalTime?: string;
  gpxFileName?: string | null;
  athleteId: string;
  targetCarbsPerHour: number;
  maxHeartRate: number;
  restingHeartRate: number;
  weatherEstimate?: WeatherEstimate;
  preRaceNutrition?: PreRaceNutrition;
  athleteMetrics?: AthleteMetrics;
  planSectors: RacePlanSector[];
  gearChecklist?: GearChecklistItem[];
  dropBags?: DropBagItem[];
  postRaceReview?: PostRaceReview;
}
