import FitParser from 'fit-file-parser';
import pako from 'pako';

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
}

export async function parseActivityFiles(files: File[]): Promise<ParsedTrainingSummary | null> {
  let totalKm = 0;
  let totalHours = 0;
  let totalDPlus = 0;
  const maxHrValues: number[] = [];
  const avgHrValues: number[] = [];
  const speedValues: number[] = [];
  let parsedCount = 0;

  for (const file of files) {
    try {
      const arrayBuffer = await file.arrayBuffer();
      let bufferToParse: ArrayBuffer | Uint8Array = arrayBuffer;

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
            console.error(`Erro ao ler FIT (${file.name}):`, error);
            resolve();
            return;
          }

          // Suporta tanto mode 'list' (data.sessions) como 'cascade' (data.activity.sessions)
          const sessions =
            data.sessions && data.sessions.length > 0
              ? data.sessions
              : data.activity?.sessions || [];

          if (sessions.length > 0) {
            const session = sessions[0];
            const dist = Number(session.total_distance) || 0;
            const timeSec =
              Number(session.total_timer_time) ||
              Number(session.total_elapsed_time) ||
              0;
            const ascent = Number(session.total_ascent) || 0;

            totalKm += dist;
            totalHours += timeSec / 3600;
            totalDPlus += ascent;

            if (session.max_heart_rate) maxHrValues.push(Number(session.max_heart_rate));
            if (session.average_heart_rate) avgHrValues.push(Number(session.average_heart_rate));

            const speedKmh = Number(session.enhanced_avg_speed || session.avg_speed || 0);
            if (speedKmh > 0) {
              speedValues.push(speedKmh);
            } else if (dist > 0 && timeSec > 0) {
              speedValues.push(dist / (timeSec / 3600));
            }
            parsedCount++;
          } else if (data.records && data.records.length > 0) {
            // Fallback: calcular diretamente a partir dos pontos (records)
            const records = data.records;
            const lastRec = records[records.length - 1];
            const dist = Number(lastRec.distance) || 0;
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
            const timeHours = lastTs > firstTs ? (lastTs - firstTs) / 3600000 : 0;

            totalKm += dist;
            totalHours += timeHours;
            totalDPlus += Math.round(gain);
            if (maxHr > 0) maxHrValues.push(maxHr);
            if (hrCount > 0) avgHrValues.push(Math.round(hrSum / hrCount));
            if (dist > 0 && timeHours > 0) speedValues.push(dist / timeHours);
            parsedCount++;
          }

          resolve();
        });
      });
    } catch (err) {
      console.error(`Falha ao processar ficheiro ${file.name}:`, err);
    }
  }

  if (parsedCount === 0) return null;

  // Se carregou 1 ou 2 treinos-chave, projeta semana típica (~3.5x); se carregou >= 3, usa a soma real
  const scaleToWeek = parsedCount >= 3 ? 1 : 3.5;

  const avgMaxHr =
    maxHrValues.length > 0
      ? Math.round(Math.max(...maxHrValues))
      : 185;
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
  const paceMinutesTotal = 60 / safeSpeed;
  const paceMin = Math.floor(paceMinutesTotal);
  const paceSec = Math.round((paceMinutesTotal - paceMin) * 60);
  const padSec = (s: number) => (s < 10 ? `0${s}` : `${s}`);

  const formattedPace = `${paceMin}:${padSec(paceSec)} min/km`;
  const flatMin = Math.max(3, paceMin - 1);
  const flatPace = `${flatMin}:${padSec(paceSec)} min/km`;
  const uphillPace = `${paceMin + 2}:${padSec(paceSec)} min/km`;
  const downhillMin = Math.max(3, paceMin - 1);
  const downhillPace = `${downhillMin}:${padSec(paceSec)} min/km`;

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
  };
}
