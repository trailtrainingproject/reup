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
  flatPace: string;
  uphillPace: string;
  downhillPace: string;
}

export interface Race {
  id: string;
  name: string;
  date: string;
  location: string;
  distance: number;
  elevation: number;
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
}
