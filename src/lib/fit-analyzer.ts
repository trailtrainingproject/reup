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
  // Se vier claramente em metros (ex.: 15400 numa corrida), converte para km
  if (val > 500) return Number((val / 1000).toFixed(3));
  return Number(val.toFixed(3));
}

function normalizeSpeedKmh(rawSpeed: any, distKm: number, hours: number): number {
  const val = Number(rawSpeed);
  if (Number.isFinite(val) && val > 0) {
    // Em corrida/trail, uma velocidade < 7.5 com distância > 2 km em < 10h costuma estar em m/s (ex.: 3.2 m/s = 11.52 km/h)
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

export async function parseActivityFiles(files: File[]): Promise<ParsedTrainingSummary | null> {
  let totalKm = 0;
  let totalHours = 0;
  let totalDPlus = 0;
  const maxHrValues: number[] = [];
  const avgHrValues: number[] = [];
  const speedValues: number[] = [];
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
            const session = sessions[0];
            distKm = normalizeDistanceKm(session.total_distance);
            const timeSec =
              Number(session.total_timer_time) ||
              Number(session.total_elapsed_time) ||
              0;
            hours = timeSec > 0 ? timeSec / 3600 : 0;
            ascentM = Math.round(Number(session.total_ascent) || 0);
            rawSpeed = session.enhanced_avg_speed || session.avg_speed;

            if (session.max_heart_rate) fileMaxHr = Number(session.max_heart_rate);
            if (session.average_heart_rate) fileAvgHr = Number(session.average_heart_rate);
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
  const computedLthr = Math.round(avgMaxHr * 0.9);
  const meanSpeedKmh =
    speedValues.length > 0
      ? speedValues.reduce((a, b) => a + b, 0) / speedValues.length
      : totalHours > 0
      ? totalKm / totalHours
      : 10.5;

  const safeSpeed = meanSpeedKmh > 0.5 ? meanSpeedKmh : 10.0;
  const formattedPace = formatPaceFromSpeedKmh(safeSpeed);
  const flatPace = formatPaceFromSpeedKmh(safeSpeed * 1.15);
  const uphillPace = formatPaceFromSpeedKmh(safeSpeed * 0.68);
  const downhillPace = formatPaceFromSpeedKmh(safeSpeed * 1.2);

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
