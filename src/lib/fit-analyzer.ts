import FitParser from 'fit-file-parser';
import pako from 'pako';

export interface ParsedFileDiagnostic {
  fileName: string;
  ok: boolean;
  distanceKm: number;
  hours: number;
  ascentM: number;
  maxHr?: number;
  avgHr?: number;
  reason?: string;
}

export interface ParsedTrainingSummary {
  weeklyKm: string;
  weeklyHours: string;
  weeklyDPlus: string;
  maxHeartRate: string;
  testedMaxHR: string;
  avgTrainingHR: string;
  lthr: string;
  avgPace: string;
  avgSpeed: string;
  flatPace: string;
  uphillPace: string;
  downhillPace: string;
  filesProcessed: number;
  totalSampleKm: number;
  totalSampleHours: number;
  totalSampleDPlus: number;
  diagnostics: ParsedFileDiagnostic[];
}

function normalizeDistanceKm(rawDist: any): number {
  const val = Number(rawDist);
  if (!Number.isFinite(val) || val <= 0) return 0;
  if (val > 500) return Number((val / 1000).toFixed(3));
  return Number(val.toFixed(3));
}

function normalizeSpeedKmh(rawSpeed: any, distKm: number, hours: number): number {
  const val = Number(rawSpeed);
  if (Number.isFinite(val) && val > 0) {
    // Em corrida/trail, valores < 7.5 podem vir em m/s quando a velocidade real em km/h é superior
    if (val < 7.5 && distKm > 2 && hours > 0 && distKm / hours > 7.5) {
      return Number((val * 3.6).toFixed(2));
    }
    return Number(val.toFixed(2));
  }
  if (distKm > 0 && hours > 0) {
    return Number((distKm / hours).toFixed(2));
  }
  return 0;
}

function formatPaceFromSpeedKmh(speedKmh: number): string {
  const safeSpeed = speedKmh > 0.5 ? speedKmh : 10.0;
  const paceMinutesTotal = 60 / safeSpeed;
  const paceMin = Math.floor(paceMinutesTotal);
  const paceSec = Math.round((paceMinutesTotal - paceMin) * 60);
  const padSec = (s: number) => (s < 10 ? `0${s}` : `${s}`);
  return `${paceMin}:${padSec(paceSec)} min/km`;
}

interface SlopeSpeedSamples {
  flatSpeeds: number[];
  uphillSpeeds: number[];
  downhillSpeeds: number[];
}

function extractSlopeSpeedsFromRecords(records: any[]): SlopeSpeedSamples {
  const result: SlopeSpeedSamples = {
    flatSpeeds: [],
    uphillSpeeds: [],
    downhillSpeeds: [],
  };

  if (!Array.isArray(records) || records.length < 2) return result;

  let prevDistKm: number | null = null;
  let prevEle: number | null = null;
  let prevTs: number | null = null;

  for (const r of records) {
    const distKm = normalizeDistanceKm(r.distance);
    const eleRaw = r.enhanced_altitude ?? r.altitude;
    const ele = typeof eleRaw === 'number' && Number.isFinite(eleRaw) ? eleRaw : null;
    const ts = r.timestamp ? new Date(r.timestamp).getTime() : NaN;

    if (
      distKm > 0 &&
      prevDistKm !== null &&
      distKm > prevDistKm &&
      Number.isFinite(ts) &&
      prevTs !== null &&
      ts > prevTs
    ) {
      const dDistKm = distKm - prevDistKm;
      const dtHours = (ts - prevTs) / 3600000;

      // Agrupa em janelas úteis (> 50m e < 10 min) para reduzir ruído de GPS/altímetro
      if (dDistKm >= 0.05 && dtHours > 0 && dtHours < 1 / 6) {
        const segSpeedKmh = normalizeSpeedKmh(r.enhanced_speed ?? r.speed, dDistKm, dtHours);

        if (segSpeedKmh >= 2.5 && segSpeedKmh <= 28) {
          if (ele !== null && prevEle !== null) {
            const dEleM = ele - prevEle;
            const gradient = dEleM / (dDistKm * 1000);

            if (gradient > 0.025) {
              result.uphillSpeeds.push(segSpeedKmh);
            } else if (gradient < -0.025) {
              result.downhillSpeeds.push(segSpeedKmh);
            } else {
              result.flatSpeeds.push(segSpeedKmh);
            }
          } else {
            result.flatSpeeds.push(segSpeedKmh);
          }
        }

        prevDistKm = distKm;
        prevEle = ele;
        prevTs = ts;
        continue;
      }
    }

    if (distKm > 0) prevDistKm = distKm;
    if (ele !== null) prevEle = ele;
    if (Number.isFinite(ts)) prevTs = ts;
  }

  return result;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

export async function parseActivityFiles(files: File[]): Promise<ParsedTrainingSummary | null> {
  let totalKm = 0;
  let totalHours = 0;
  let totalDPlus = 0;
  const maxHrValues: number[] = [];
  const avgHrValues: number[] = [];
  const speedValues: number[] = [];
  const flatSpeedSamples: number[] = [];
  const uphillSpeedSamples: number[] = [];
  const downhillSpeedSamples: number[] = [];
  const diagnostics: ParsedFileDiagnostic[] = [];
  let parsedCount = 0;

  for (const file of files) {
    try {
      const arrayBuffer = await file.arrayBuffer();
      let bufferToParse: Uint8Array;

      if (file.name.toLowerCase().endsWith('.gz')) {
        bufferToParse = pako.inflate(new Uint8Array(arrayBuffer));
      } else {
        bufferToParse = new Uint8Array(arrayBuffer);
      }

      await new Promise<void>((resolve) => {
        const fitParser = new FitParser({
          force: true,
          speedUnit: 'km/h',
          lengthUnit: 'km',
          temperatureUnit: 'celsius',
          elapsedTimeNotifications: true,
          mode: 'both',
        });

        fitParser.parse(bufferToParse as any, (error: any, data: any) => {
          if (error || !data) {
            diagnostics.push({
              fileName: file.name,
              ok: false,
              distanceKm: 0,
              hours: 0,
              ascentM: 0,
              reason: error?.message || 'Estrutura FIT inválida',
            });
            resolve();
            return;
          }

          const sessions =
            data.sessions && data.sessions.length > 0
              ? data.sessions
              : data.activity?.sessions || [];

          const laps =
            data.laps && data.laps.length > 0
              ? data.laps
              : data.activity?.laps || [];

          let distKm = 0;
          let hours = 0;
          let ascentM = 0;
          let fileMaxHr: number | undefined;
          let fileAvgHr: number | undefined;
          let rawSpeed: any;

          if (sessions.length > 0) {
            let timeSecSum = 0;
            const sessMaxHrs: number[] = [];
            const sessAvgHrs: number[] = [];
            const sessSpeeds: number[] = [];

            for (const session of sessions) {
              const sDist = normalizeDistanceKm(session.total_distance);
              const sTimeSec =
                Number(session.total_timer_time) ||
                Number(session.total_elapsed_time) ||
                0;
              const sHours = sTimeSec > 0 ? sTimeSec / 3600 : 0;
              const sAscent = Math.round(Number(session.total_ascent) || 0);
              const sSpeedRaw = session.enhanced_avg_speed || session.avg_speed;

              distKm += sDist;
              timeSecSum += sTimeSec;
              ascentM += sAscent;

              const sSpeed = normalizeSpeedKmh(sSpeedRaw, sDist, sHours);
              if (sSpeed > 0) sessSpeeds.push(sSpeed);

              if (session.max_heart_rate) sessMaxHrs.push(Number(session.max_heart_rate));
              if (session.average_heart_rate) sessAvgHrs.push(Number(session.average_heart_rate));
            }

            hours = timeSecSum > 0 ? timeSecSum / 3600 : 0;
            if (sessMaxHrs.length > 0) fileMaxHr = Math.max(...sessMaxHrs);
            if (sessAvgHrs.length > 0) {
              fileAvgHr = Math.round(sessAvgHrs.reduce((a, b) => a + b, 0) / sessAvgHrs.length);
            }
            if (sessSpeeds.length > 0) {
              rawSpeed = sessSpeeds.reduce((a, b) => a + b, 0) / sessSpeeds.length;
            }
          } else if (laps.length > 0) {
            let timeSecSum = 0;
            const hrMaxList: number[] = [];
            const hrAvgList: number[] = [];

            for (const lap of laps) {
              distKm += normalizeDistanceKm(lap.total_distance);
              timeSecSum += Number(lap.total_timer_time) || Number(lap.total_elapsed_time) || 0;
              ascentM += Math.round(Number(lap.total_ascent) || 0);
              if (lap.max_heart_rate) hrMaxList.push(Number(lap.max_heart_rate));
              if (lap.avg_heart_rate || lap.average_heart_rate) {
                hrAvgList.push(Number(lap.avg_heart_rate || lap.average_heart_rate));
              }
            }
            hours = timeSecSum > 0 ? timeSecSum / 3600 : 0;
            if (hrMaxList.length > 0) fileMaxHr = Math.max(...hrMaxList);
            if (hrAvgList.length > 0) {
              fileAvgHr = Math.round(hrAvgList.reduce((a, b) => a + b, 0) / hrAvgList.length);
            }
          } else if (data.records && data.records.length > 0) {
            const records = data.records;
            const lastRec = records[records.length - 1];
            distKm = normalizeDistanceKm(lastRec.distance);

            let gain = 0;
            let lastEle: number | null = null;
            let hrSum = 0;
            let hrCount = 0;
            let maxHr = 0;

            for (const r of records) {
              const ele = r.enhanced_altitude ?? r.altitude;
              if (typeof ele === 'number') {
                if (lastEle !== null && ele - lastEle >= 1.5) {
                  gain += ele - lastEle;
                  lastEle = ele;
                } else if (lastEle === null || lastEle - ele >= 1.5) {
                  lastEle = ele;
                }
              }
              if (typeof r.heart_rate === 'number' && r.heart_rate > 0) {
                hrSum += r.heart_rate;
                hrCount++;
                if (r.heart_rate > maxHr) maxHr = r.heart_rate;
              }
            }

            const firstTs = records[0]?.timestamp ? new Date(records[0].timestamp).getTime() : 0;
            const lastTs = lastRec?.timestamp ? new Date(lastRec.timestamp).getTime() : 0;
            hours = lastTs > firstTs ? (lastTs - firstTs) / 3600000 : 0;
            ascentM = Math.round(gain);
            if (maxHr > 0) fileMaxHr = maxHr;
            if (hrCount > 0) fileAvgHr = Math.round(hrSum / hrCount);
          }

          if (data.records && data.records.length > 1) {
            const slopeSamples = extractSlopeSpeedsFromRecords(data.records);
            flatSpeedSamples.push(...slopeSamples.flatSpeeds);
            uphillSpeedSamples.push(...slopeSamples.uphillSpeeds);
            downhillSpeedSamples.push(...slopeSamples.downhillSpeeds);
          }

          if (distKm <= 0 && hours <= 0 && !fileMaxHr && !fileAvgHr) {
            diagnostics.push({
              fileName: file.name,
              ok: false,
              distanceKm: 0,
              hours: 0,
              ascentM: 0,
              reason: 'Sem sessão, voltas ou registos de atividade detetados',
            });
            resolve();
            return;
          }

          const speedKmh = normalizeSpeedKmh(rawSpeed, distKm, hours);
          totalKm += distKm;
          totalHours += hours;
          totalDPlus += ascentM;

          if (fileMaxHr && fileMaxHr > 0) maxHrValues.push(fileMaxHr);
          if (fileAvgHr && fileAvgHr > 0) avgHrValues.push(fileAvgHr);
          if (speedKmh > 0) speedValues.push(speedKmh);

          parsedCount++;
          diagnostics.push({
            fileName: file.name,
            ok: true,
            distanceKm: Number(distKm.toFixed(2)),
            hours: Number(hours.toFixed(2)),
            ascentM,
            maxHr: fileMaxHr,
            avgHr: fileAvgHr,
          });
          resolve();
        });
      });
    } catch (err: any) {
      diagnostics.push({
        fileName: file.name,
        ok: false,
        distanceKm: 0,
        hours: 0,
        ascentM: 0,
        reason: err?.message || 'Falha ao descomprimir ou ler ficheiro',
      });
    }
  }

  if (parsedCount === 0) {
    return {
      weeklyKm: '0',
      weeklyHours: '0',
      weeklyDPlus: '0',
      maxHeartRate: '185',
      testedMaxHR: '190',
      avgTrainingHR: '145',
      lthr: '172',
      avgPace: '5:10 min/km',
      avgSpeed: '11.6 km/h',
      flatPace: '4:30 min/km',
      uphillPace: '7:45 min/km',
      downhillPace: '4:15 min/km',
      filesProcessed: 0,
      totalSampleKm: 0,
      totalSampleHours: 0,
      totalSampleDPlus: 0,
      diagnostics,
    };
  }

  const scaleToWeek = parsedCount >= 3 ? 1 : 3.5;

  const avgMaxHr =
    maxHrValues.length > 0 ? Math.round(Math.max(...maxHrValues)) : 185;
  const avgTrainingHeartRate =
    avgHrValues.length > 0
      ? Math.round(avgHrValues.reduce((a, b) => a + b, 0) / avgHrValues.length)
      : 145;

  // Estima LTHR combinando FC máxima e FC média de treino dentro de um intervalo fisiológico prudente
  const rawLthr =
    avgHrValues.length > 0
      ? Math.round(avgMaxHr * 0.86 + Math.min(avgTrainingHeartRate, avgMaxHr * 0.9) * 0.04)
      : Math.round(avgMaxHr * 0.9);
  const computedLthr = Math.max(
    Math.round(avgMaxHr * 0.84),
    Math.min(Math.round(avgMaxHr * 0.93), rawLthr)
  );

  const meanSpeedKmh =
    speedValues.length > 0
      ? speedValues.reduce((a, b) => a + b, 0) / speedValues.length
      : totalHours > 0
      ? totalKm / totalHours
      : 10.5;

  const safeSpeed = meanSpeedKmh > 0.5 ? meanSpeedKmh : 10.0;
  const formattedPace = formatPaceFromSpeedKmh(safeSpeed);

  const avgFlatSpeed = average(flatSpeedSamples) ?? safeSpeed * 1.15;
  const avgUphillSpeed = average(uphillSpeedSamples) ?? safeSpeed * 0.68;
  const avgDownhillSpeed = average(downhillSpeedSamples) ?? safeSpeed * 1.2;

  const flatPace = formatPaceFromSpeedKmh(avgFlatSpeed);
  const uphillPace = formatPaceFromSpeedKmh(avgUphillSpeed);
  const downhillPace = formatPaceFromSpeedKmh(avgDownhillSpeed);

  return {
    weeklyKm: (totalKm * scaleToWeek).toFixed(1),
    weeklyHours: (totalHours * scaleToWeek).toFixed(1),
    weeklyDPlus: String(Math.round(totalDPlus * scaleToWeek)),
    maxHeartRate: String(avgMaxHr),
    testedMaxHR: String(avgMaxHr),
    avgTrainingHR: String(avgTrainingHeartRate),
    lthr: String(computedLthr),
    avgPace: formattedPace,
    avgSpeed: `${safeSpeed.toFixed(1)} km/h`,
    flatPace,
    uphillPace,
    downhillPace,
    filesProcessed: parsedCount,
    totalSampleKm: Number(totalKm.toFixed(1)),
    totalSampleHours: Number(totalHours.toFixed(1)),
    totalSampleDPlus: Math.round(totalDPlus),
    diagnostics,
  };
}
