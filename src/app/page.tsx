'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Mountain,
  Trophy,
  LogIn,
  Activity,
  X,
  UserCheck,
  Lock,
  Mail,
  Loader2,
  Users,
  Sparkles,
  Apple,
  Trash2,
  Edit2,
  MapPin,
  UserPlus,
  Phone,
  Scale,
  User,
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Zap,
  Heart,
  CloudSun,
  Calendar,
  Printer,
  Clock,
  HardDrive,
  FlaskConical,
  Flag,
  Backpack,
  ClipboardCheck,
  Smartphone,
  Droplets
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Race, GearChecklistItem, DropBagItem } from '../types/trailx';
import { analyzeGPX, buildRaceSectorsFromGPX } from '../lib/gpx-analyzer';
import { parseActivityFiles, ParsedFileDiagnostic } from '../lib/fit-analyzer';
import { fetchWeatherEstimate } from '../lib/weather';
import {
  generatePreRaceNutrition,
  buildDuringRaceSectorNutrition,
  summarizeDuringRacePlan
} from '../lib/nutrition';
import { analyzeLactateCurve, LactateStage, LactateAnalysisResult } from '../lib/lactate';
import { localStorageService, LocalAthlete } from '../lib/storage';
import AthleteRaceView from '../components/AthleteRaceView';

export interface SavedLactateTest {
  id: string;
  athlete_id: string;
  test_date: string;
  test_type: 'campo_subida' | 'pista' | 'passadeira' | 'estimado';
  stages: LactateStage[];
  lt1_hr: number | null;
  lt1_pace: string | null;
  lt1_lactate: number | null;
  lt2_hr: number | null;
  lt2_pace: string | null;
  lt2_lactate: number | null;
  notes?: string | null;
}

const DEFAULT_GEAR: GearChecklistItem[] = [
  { id: 'g1', item: 'Mochila / colete de hidratação + reservatórios', checked: false },
  { id: 'g2', item: 'Corta-vento / impermeável com costura selada', checked: false },
  { id: 'g3', item: 'Manta térmica de sobrevivência', checked: false },
  { id: 'g4', item: 'Frontal + pilha/bateria suplente', checked: false },
  { id: 'g5', item: 'Telemóvel carregado com track GPX e contacto emergência', checked: false },
];

const LACTATE_LOCAL_KEY = 'trailx_local_lactate_tests_v1';

function getLocalLactateTests(): SavedLactateTest[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LACTATE_LOCAL_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocalLactateTest(test: SavedLactateTest): SavedLactateTest[] {
  const current = getLocalLactateTests();
  const updated = [test, ...current];
  if (typeof window !== 'undefined') {
    localStorage.setItem(LACTATE_LOCAL_KEY, JSON.stringify(updated));
  }
  return updated;
}

function parseDurationToMinutes(label?: string): number | null {
  if (!label) return null;
  let totalMinutes = 0;
  const hourMatch = label.match(/(\d+)\s*h/i);
  const minMatch = label.match(/(\d+)\s*m/i);
  if (hourMatch) totalMinutes += parseInt(hourMatch[1], 10) * 60;
  if (minMatch) totalMinutes += parseInt(minMatch[1], 10);
  if (totalMinutes > 0) return totalMinutes;

  const colonMatch = label.match(/(\d+):(\d{2})/);
  if (colonMatch) {
    return parseInt(colonMatch[1], 10) * 60 + parseInt(colonMatch[2], 10);
  }
  return null;
}

function extractTempMaxCelsius(tempMax?: string): number | undefined {
  if (!tempMax) return undefined;
  const match = tempMax.match(/-?\d+/);
  return match ? parseInt(match[0], 10) : undefined;
}

function getSectorNutritionForRace(race: Race, sector: any, sectorIndex: number) {
  const totalSectors = Math.max(1, race.planSectors?.length || 1);
  const parsedSectorMinutes = parseDurationToMinutes(sector?.estimatedTimeFormatted);
  const parsedTotalMinutes = parseDurationToMinutes(race.estimatedTotalTime);
  const fallbackMinutes = parsedTotalMinutes
    ? parsedTotalMinutes / totalSectors
    : Math.max(45, ((race.distance || 20) / totalSectors) * 9);

  const durationMinutes = parsedSectorMinutes || fallbackMinutes;
  const tempMaxCelsius = extractTempMaxCelsius(race.weatherEstimate?.tempMax);
  const conditionText = `${race.weatherEstimate?.condition || ''} ${race.weatherEstimate?.humidity || ''}`.toLowerCase();
  const isHotOrHumid =
    (tempMaxCelsius !== undefined && tempMaxCelsius >= 24) ||
    conditionText.includes('calor') ||
    conditionText.includes('quente') ||
    conditionText.includes('húmid') ||
    conditionText.includes('humidade');

  return buildDuringRaceSectorNutrition({
    durationMinutes,
    carbsPerHour: race.targetCarbsPerHour || 60,
    tempMaxCelsius,
    isHotOrHumid: isHotOrHumid || sectorIndex >= 2 && (tempMaxCelsius !== undefined ? tempMaxCelsius : 18) >= 21,
  });
}

export default function CoachDashboard() {
  const [view, setView] = useState<'public' | 'login' | 'coach'>('public');
  const [activeTab, setActiveTab] = useState<
    'athletes-list' | 'new-athlete' | 'athlete-profile' | 'races-list' | 'new-race' | 'lactate'
  >('athletes-list');

  const [athleteModeRaceId, setAthleteModeRaceId] = useState<string | null>(null);

  const [useSupabase, setUseSupabase] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [coachProfile, setCoachProfile] = useState<{ id: string; full_name?: string } | null>(null);
  const [athletes, setAthletes] = useState<LocalAthlete[]>([]);
  const [selectedAthlete, setSelectedAthlete] = useState<LocalAthlete | null>(null);
  const [addingAthlete, setAddingAthlete] = useState(false);

  const [filterAthleteId, setFilterAthleteId] = useState<string>('all');
  const [expandedRaceIds, setExpandedRaceIds] = useState<{ [key: string]: boolean }>({});

  const [newAthlete, setNewAthlete] = useState({
    name: '',
    email: '',
    phone: '',
    birthDate: '',
    age: '',
    gender: 'Masculino',
    weight: ''
  });

  const [races, setRaces] = useState<Race[]>([]);
  const [editingRaceId, setEditingRaceId] = useState<string | null>(null);

  const [raceForm, setRaceForm] = useState({
    name: '',
    date: new Date().toISOString().split('T')[0],
    location: 'Penacova',
    distance: '',
    elevation: '',
    checkpointsInput: '',
    athleteId: '',
    targetCarbsPerHour: '60',
    maxHeartRate: '185',
    restingHeartRate: '50',
    weeklyKm: '55',
    weeklyHours: '7.5',
    weeklyDPlus: '2200',
    minHeartRate: '42',
    testedMaxHR: '190',
    avgTrainingHR: '145',
    lthr: '172',
    lt1Hr: '',
    lt2Hr: '',
    avgPace: '5:10 min/km',
    avgSpeed: '11.6 km/h',
    flatPace: '4:30 min/km',
    uphillPace: '7:45 min/km',
    downhillPace: '4:15 min/km'
  });

  const [gpxFile, setGpxFile] = useState<File | null>(null);
  const [gpxSummaryMsg, setGpxSummaryMsg] = useState<string | null>(null);
  const [activityFiles, setActivityFiles] = useState<File[]>([]);
  const [fitSummaryMsg, setFitSummaryMsg] = useState<string | null>(null);
  const [fitDiagnostics, setFitDiagnostics] = useState<ParsedFileDiagnostic[]>([]);
  const [analyzingActivity, setAnalyzingActivity] = useState(false);

  const [lactateAthleteId, setLactateAthleteId] = useState<string>('');
  const [lactateTestType, setLactateTestType] = useState<'campo_subida' | 'pista' | 'passadeira' | 'estimado'>('campo_subida');
  const [lactateStages, setLactateStages] = useState<LactateStage[]>([
    { id: 's1', stageOrder: 1, label: 'Patamar 1', paceOrSpeed: '6:00 min/km', paceMinutes: 6.0, heartRate: 135, lactateMmol: 1.2, rpe: 3 },
    { id: 's2', stageOrder: 2, label: 'Patamar 2', paceOrSpeed: '5:20 min/km', paceMinutes: 5.33, heartRate: 148, lactateMmol: 1.8, rpe: 5 },
    { id: 's3', stageOrder: 3, label: 'Patamar 3', paceOrSpeed: '4:50 min/km', paceMinutes: 4.83, heartRate: 162, lactateMmol: 3.1, rpe: 7 },
    { id: 's4', stageOrder: 4, label: 'Patamar 4', paceOrSpeed: '4:25 min/km', paceMinutes: 4.42, heartRate: 175, lactateMmol: 5.4, rpe: 9 },
  ]);
  const [newStageForm, setNewStageForm] = useState({
    label: '',
    paceOrSpeed: '4:10 min/km',
    heartRate: '182',
    lactateMmol: '7.2',
    rpe: '9'
  });
  const [lactateSavedMsg, setLactateSavedMsg] = useState<string | null>(null);
  const [lactateHistory, setLactateHistory] = useState<SavedLactateTest[]>([]);

  const loadLactateHistoryForAthlete = useCallback(
    async (athleteId: string, coachId?: string, onlineMode?: boolean) => {
      if (!athleteId) {
        setLactateHistory([]);
        return;
      }

      const localMatches = getLocalLactateTests()
        .filter((t) => t.athlete_id === athleteId)
        .sort((a, b) => (a.test_date < b.test_date ? 1 : -1));

      if (onlineMode && coachId) {
        try {
          const { data, error } = await supabase
            .from('lactate_tests')
            .select('*')
            .eq('athlete_id', athleteId)
            .eq('coach_id', coachId)
            .order('test_date', { ascending: false })
            .order('created_at', { ascending: false });

          if (!error && data) {
            const mapped: SavedLactateTest[] = data.map((row: any) => ({
              id: row.id,
              athlete_id: row.athlete_id,
              test_date: row.test_date || new Date().toISOString().split('T')[0],
              test_type: row.test_type || 'campo_subida',
              stages: Array.isArray(row.stages) ? row.stages : [],
              lt1_hr: row.lt1_hr !== undefined ? row.lt1_hr : null,
              lt1_pace: row.lt1_pace !== undefined ? row.lt1_pace : null,
              lt1_lactate: row.lt1_lactate != null ? Number(row.lt1_lactate) : null,
              lt2_hr: row.lt2_hr !== undefined ? row.lt2_hr : null,
              lt2_pace: row.lt2_pace !== undefined ? row.lt2_pace : null,
              lt2_lactate: row.lt2_lactate != null ? Number(row.lt2_lactate) : null,
              notes: row.notes !== undefined ? row.notes : null,
            }));
            setLactateHistory(mapped);
            return;
          }
        } catch {
          // Usa histórico local se falhar
        }
      }

      setLactateHistory(localMatches);
    },
    []
  );

  const enterLocalMode = useCallback(() => {
    setUseSupabase(false);
    setAthleteModeRaceId(null);
    const coach = localStorageService.loginLocal();
    setCoachProfile(coach);
    const loadedAthletes = localStorageService.getAthletes();
    const loadedRaces = localStorageService.getRaces().map((r) => ({
      ...r,
      gearChecklist: r.gearChecklist || DEFAULT_GEAR,
      dropBags: r.dropBags || [],
    }));
    setAthletes(loadedAthletes);
    setRaces(loadedRaces);
    if (loadedAthletes.length > 0) {
      const firstId = loadedAthletes[0].id;
      setRaceForm((prev) => ({ ...prev, athleteId: prev.athleteId || firstId }));
      setLactateAthleteId((prev) => prev || firstId);
    }
    setView('coach');
  }, []);

  const loadFromSupabase = useCallback(
    async (userId: string, userEmail: string) => {
      setLoading(true);
      setAthleteModeRaceId(null);
      try {
        const { data: profile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();

        const coach = profile || { id: userId, full_name: userEmail };
        setCoachProfile(coach);
        setUseSupabase(true);
        setView('coach');

        const { data: athData } = await supabase
          .from('profiles')
          .select('*')
          .eq('coach_id', userId)
          .eq('role', 'athlete');

        const loadedAthletes: LocalAthlete[] = (athData || []).map((a: any) => ({
          id: a.id,
          name: a.full_name || a.name || 'Atleta',
          full_name: a.full_name || a.name || 'Atleta',
          email: a.email,
          phone: a.phone,
          birth_date: a.birth_date,
          age: a.age,
          gender: a.gender || 'Masculino',
          weight: a.weight ? Number(a.weight) : null,
          role: 'athlete',
          coach_id: a.coach_id,
        }));

        setAthletes(loadedAthletes);
        if (loadedAthletes.length > 0) {
          const firstId = loadedAthletes[0].id;
          setRaceForm((prev) => ({ ...prev, athleteId: prev.athleteId || firstId }));
          setLactateAthleteId((prev) => prev || firstId);
        }

        const { data: raceData } = await supabase
          .from('races')
          .select('*')
          .eq('coach_id', userId);

        const formattedRaces: Race[] = (raceData || []).map((r: any) => ({
          id: r.id,
          name: r.name,
          date: r.date,
          location: r.location,
          distance: Number(r.distance),
          elevation: Number(r.elevation || 0),
          checkpointKms: r.checkpoint_kms || [],
          estimatedTotalTime: r.estimated_total_time,
          athleteId: r.athlete_id,
          targetCarbsPerHour: Number(r.target_carbs_per_hour || 60),
          maxHeartRate: Number(r.max_heart_rate || 185),
          restingHeartRate: Number(r.resting_heart_rate || 50),
          gpxFileName: r.gpx_file_name,
          weatherEstimate: r.weather_estimate,
          preRaceNutrition: r.pre_race_nutrition,
          athleteMetrics: r.athlete_metrics,
          planSectors: r.plan_sectors || [],
          gearChecklist: r.gear_checklist || DEFAULT_GEAR,
          dropBags: r.drop_bags || [],
          postRaceReview: r.post_race_review,
        }));
        setRaces(formattedRaces);
      } catch (err) {
        console.error('Erro ao ler Supabase, a alternar para modo local:', err);
        enterLocalMode();
      } finally {
        setLoading(false);
      }
    },
    [enterLocalMode]
  );

  useEffect(() => {
    const initApp = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          await loadFromSupabase(session.user.id, session.user.email || 'Treinador');
          return;
        }
      } catch {
        // Fallback para modo local
      }

      const existingLocal = localStorageService.getCoachSession();
      if (existingLocal) {
        enterLocalMode();
      }
    };
    initApp();
  }, [enterLocalMode, loadFromSupabase]);

  useEffect(() => {
    if (activeTab === 'lactate' && lactateAthleteId) {
      loadLactateHistoryForAthlete(lactateAthleteId, coachProfile?.id, useSupabase);
    }
  }, [activeTab, lactateAthleteId, coachProfile?.id, useSupabase, loadLactateHistoryForAthlete]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (data.user) {
        await loadFromSupabase(data.user.id, data.user.email || email);
      }
    } catch (err: any) {
      setErrorMessage(
        (err.message || 'Falha no login Supabase') + ' — pode também clicar em "Entrar em Modo Local".'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    if (useSupabase) {
      await supabase.auth.signOut();
    }
    localStorageService.logoutLocal();
    setUseSupabase(false);
    setAthleteModeRaceId(null);
    setCoachProfile(null);
    setView('public');
  };

  const handleBirthDateChange = (dateString: string) => {
    let calculatedAge = '';
    if (dateString) {
      const birth = new Date(dateString);
      const today = new Date();
      let age = today.getFullYear() - birth.getFullYear();
      const monthDiff = today.getMonth() - birth.getMonth();
      if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
        age--;
      }
      calculatedAge = age > 0 ? String(age) : '';
    }
    setNewAthlete((prev) => ({ ...prev, birthDate: dateString, age: calculatedAge }));
  };

  const handleAddAthlete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAthlete.name || !coachProfile) return;
    setAddingAthlete(true);

    const athlete: LocalAthlete = {
      id: crypto.randomUUID(),
      name: newAthlete.name,
      full_name: newAthlete.name,
      email: newAthlete.email || null,
      phone: newAthlete.phone || null,
      birth_date: newAthlete.birthDate || null,
      age: newAthlete.age ? parseInt(newAthlete.age, 10) : null,
      gender: newAthlete.gender,
      weight: newAthlete.weight ? parseFloat(newAthlete.weight) : null,
      role: 'athlete',
      coach_id: coachProfile.id,
    };

    try {
      if (useSupabase) {
        const { error } = await supabase.from('profiles').insert([athlete]);
        if (error) throw error;
        await loadFromSupabase(coachProfile.id, coachProfile.full_name || '');
      } else {
        const updated = localStorageService.saveAthlete(athlete);
        setAthletes(updated);
      }

      if (!raceForm.athleteId) {
        setRaceForm((prev) => ({ ...prev, athleteId: athlete.id }));
      }
      setLactateAthleteId((prev) => prev || athlete.id);
      setNewAthlete({ name: '', email: '', phone: '', birthDate: '', age: '', gender: 'Masculino', weight: '' });
      setActiveTab('athletes-list');
    } catch (err: any) {
      alert('Erro ao guardar atleta: ' + (err.message || ''));
    } finally {
      setAddingAthlete(false);
    }
  };

  const handleDeleteAthlete = async (athleteId: string) => {
    if (!confirm('Tem a certeza que deseja remover este atleta?')) return;
    if (useSupabase && coachProfile) {
      const { error } = await supabase.from('profiles').delete().eq('id', athleteId);
      if (error) {
        alert('Erro ao eliminar no Supabase: ' + error.message);
        return;
      }
      await loadFromSupabase(coachProfile.id, coachProfile.full_name || '');
    } else {
      const updated = localStorageService.deleteAthlete(athleteId);
      setAthletes(updated);
    }

    if (selectedAthlete?.id === athleteId) {
      setSelectedAthlete(null);
      setActiveTab('athletes-list');
    }
  };

  const handleGpxFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setGpxFile(file);
    setGpxSummaryMsg(null);
    if (!file) return;

    try {
      const text = await file.text();
      const stats = analyzeGPX(text);
      setRaceForm((prev) => ({
        ...prev,
        name: prev.name.trim() ? prev.name : file.name.replace(/\.gpx$/i, '').replace(/[_-]+/g, ' '),
        distance: String(stats.totalDistanceKm),
        elevation: String(stats.totalElevationGain),
      }));
      setGpxSummaryMsg(
        `GPX lido: ${stats.totalDistanceKm} km | +${stats.totalElevationGain}m D+ / -${stats.totalElevationLoss}m D- (${stats.pointsCount} pontos)`
      );
    } catch (err: any) {
      setGpxSummaryMsg(`Erro ao ler GPX: ${err.message || 'ficheiro inválido'}`);
    }
  };

  const handleActivityFilesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setActivityFiles(files);
    setAnalyzingActivity(true);
    setFitSummaryMsg(null);
    setFitDiagnostics([]);

    try {
      const summary = await parseActivityFiles(files);
      if (summary) {
        setFitDiagnostics(summary.diagnostics || []);
      }
      if (summary && summary.filesProcessed > 0) {
        setRaceForm((prev) => ({
          ...prev,
          weeklyKm: summary.weeklyKm,
          weeklyHours: summary.weeklyHours,
          weeklyDPlus: summary.weeklyDPlus,
          maxHeartRate: summary.maxHeartRate,
          testedMaxHR: summary.testedMaxHR,
          avgTrainingHR: summary.avgTrainingHR,
          lthr: summary.lthr,
          avgPace: summary.avgPace,
          avgSpeed: summary.avgSpeed,
          flatPace: summary.flatPace,
          uphillPace: summary.uphillPace,
          downhillPace: summary.downhillPace,
        }));
        setFitSummaryMsg(
          `${summary.filesProcessed} treino(s) lido(s): ${summary.totalSampleKm} km, +${summary.totalSampleDPlus}m D+, Ritmo médio ${summary.avgPace}, FC Máx ${summary.maxHeartRate} bpm`
        );
      } else {
        setFitSummaryMsg('Não foi possível extrair sessões válidas deste(s) ficheiro(s) .FIT/.GZ.');
      }
    } catch {
      setFitSummaryMsg('Erro técnico ao interpretar os ficheiros .FIT.');
    } finally {
      setAnalyzingActivity(false);
    }
  };

  const parseCheckpointsInput = (input: string, maxDist: number): number[] => {
    return input
      .split(',')
      .map((s) => parseFloat(s.trim().replace(',', '.')))
      .filter((n) => !Number.isNaN(n) && n > 0 && n < maxDist)
      .sort((a, b) => a - b);
  };

  const handleSaveRace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!raceForm.name || !raceForm.distance || !coachProfile) return;

    const targetAthleteId = raceForm.athleteId || (athletes.length > 0 ? athletes[0].id : '');
    const dist = parseFloat(raceForm.distance);
    const elev = parseInt(raceForm.elevation, 10) || 0;
    const carbs = parseInt(raceForm.targetCarbsPerHour, 10) || 60;
    const maxHR = parseInt(raceForm.maxHeartRate, 10) || 185;
    const restHR = parseInt(raceForm.restingHeartRate, 10) || 50;
    const checkpointKms = parseCheckpointsInput(raceForm.checkpointsInput, dist);

    let gpxTextContent: string | null = null;
    if (gpxFile) {
      gpxTextContent = await gpxFile.text();
    }

    const { sectors: planSectors, totalEstimatedTime } = buildRaceSectorsFromGPX({
      distanceKm: dist,
      elevationGain: elev,
      carbsPerHour: carbs,
      maxHR,
      restHR,
      paces: {
        flatPace: raceForm.flatPace,
        uphillPace: raceForm.uphillPace,
        downhillPace: raceForm.downhillPace,
      },
      gpxText: gpxTextContent,
      checkpointKm: checkpointKms.length > 0 ? checkpointKms : undefined,
    });

    const assignedAth = athletes.find((a) => a.id === targetAthleteId);
    const athWeight = assignedAth?.weight ? Number(assignedAth.weight) : 70;
    const preRaceNutrition = generatePreRaceNutrition(athWeight);
    const weatherEstimate = await fetchWeatherEstimate(raceForm.location, raceForm.date);

    const existingRace = editingRaceId ? races.find((r) => r.id === editingRaceId) : undefined;

    const raceObj: Race = {
      id: editingRaceId || crypto.randomUUID(),
      name: raceForm.name,
      date: raceForm.date,
      location: raceForm.location,
      distance: dist,
      elevation: elev,
      checkpointKms,
      estimatedTotalTime: totalEstimatedTime,
      athleteId: targetAthleteId,
      targetCarbsPerHour: carbs,
      maxHeartRate: maxHR,
      restingHeartRate: restHR,
      gpxFileName: gpxFile ? gpxFile.name : existingRace?.gpxFileName || null,
      weatherEstimate,
      preRaceNutrition,
      athleteMetrics: {
        weeklyKm: raceForm.weeklyKm,
        weeklyHours: raceForm.weeklyHours,
        weeklyDPlus: raceForm.weeklyDPlus,
        lthr: raceForm.lthr,
        lt1Hr: raceForm.lt1Hr || undefined,
        lt2Hr: raceForm.lt2Hr || undefined,
        flatPace: raceForm.flatPace,
        uphillPace: raceForm.uphillPace,
        downhillPace: raceForm.downhillPace,
      },
      planSectors,
      gearChecklist: existingRace?.gearChecklist || DEFAULT_GEAR,
      dropBags: existingRace?.dropBags || [],
      postRaceReview: existingRace?.postRaceReview,
    };

    try {
      if (useSupabase) {
        const dbPayload = {
          id: raceObj.id,
          name: raceObj.name,
          date: raceObj.date,
          location: raceObj.location,
          distance: raceObj.distance,
          elevation: raceObj.elevation,
          estimated_total_time: raceObj.estimatedTotalTime,
          athlete_id: raceObj.athleteId || null,
          coach_id: coachProfile.id,
          target_carbs_per_hour: raceObj.targetCarbsPerHour,
          max_heart_rate: raceObj.maxHeartRate,
          resting_heart_rate: raceObj.restingHeartRate,
          gpx_file_name: raceObj.gpxFileName,
          weather_estimate: raceObj.weatherEstimate,
          pre_race_nutrition: raceObj.preRaceNutrition,
          athlete_metrics: raceObj.athleteMetrics,
          plan_sectors: raceObj.planSectors,
          gear_checklist: raceObj.gearChecklist,
          drop_bags: raceObj.dropBags,
          post_race_review: raceObj.postRaceReview || null,
        };

        const { error } = editingRaceId
          ? await supabase.from('races').update(dbPayload).eq('id', editingRaceId)
          : await supabase.from('races').insert([dbPayload]);

        if (error) throw error;
        await loadFromSupabase(coachProfile.id, coachProfile.full_name || '');
      } else {
        const updated = localStorageService.saveRace(raceObj);
        setRaces(updated);
      }

      setEditingRaceId(null);
      setGpxFile(null);
      setGpxSummaryMsg(null);
      setActivityFiles([]);
      setFitSummaryMsg(null);
      setFitDiagnostics([]);
      setActiveTab('races-list');
    } catch (err: any) {
      alert('Erro ao guardar plano de prova: ' + (err.message || ''));
    }
  };

  const persistRaceUpdates = async (updatedRace: Race) => {
    const nextList = races.map((r) => (r.id === updatedRace.id ? updatedRace : r));
    setRaces(nextList);
    if (!useSupabase) {
      localStorageService.saveRace(updatedRace);
      return;
    }
    await supabase
      .from('races')
      .update({
        gear_checklist: updatedRace.gearChecklist,
        drop_bags: updatedRace.dropBags,
        post_race_review: updatedRace.postRaceReview,
      })
      .eq('id', updatedRace.id);
  };

  const toggleGearItem = async (race: Race, itemId: string) => {
    const nextGear = (race.gearChecklist || DEFAULT_GEAR).map((g) =>
      g.id === itemId ? { ...g, checked: !g.checked } : g
    );
    await persistRaceUpdates({ ...race, gearChecklist: nextGear });
  };

  const handleAddDropBag = async (race: Race, kmStr: string, station: string, items: string) => {
    const kmVal = parseFloat(kmStr);
    if (Number.isNaN(kmVal) || !station.trim() || !items.trim()) return;
    const bag: DropBagItem = {
      id: crypto.randomUUID(),
      km: kmVal,
      stationName: station.trim(),
      itemsToLeave: items.trim(),
    };
    const nextBags = [...(race.dropBags || []), bag].sort((a, b) => a.km - b.km);
    await persistRaceUpdates({ ...race, dropBags: nextBags });
  };

  const handleSavePostRaceReview = async (
    race: Race,
    reviewData: {
      actualTotalTime: string;
      stomachRating: number;
      legsRating: number;
      pacingRating: number;
      notes: string;
    }
  ) => {
    await persistRaceUpdates({
      ...race,
      postRaceReview: reviewData,
    });
  };

  const lactateResult: LactateAnalysisResult = analyzeLactateCurve(lactateStages);

  const handleAddLactateStage = () => {
    const lac = parseFloat(newStageForm.lactateMmol.replace(',', '.'));
    const hr = parseInt(newStageForm.heartRate, 10);
    if (Number.isNaN(lac) || Number.isNaN(hr)) return;

    const paceMatch = newStageForm.paceOrSpeed.match(/(\d+):(\d+)/);
    const paceMinutes = paceMatch
      ? parseInt(paceMatch[1], 10) + parseInt(paceMatch[2], 10) / 60
      : 5.0;

    const nextOrder = lactateStages.length + 1;
    setLactateStages((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        stageOrder: nextOrder,
        label: newStageForm.label.trim() || `Patamar ${nextOrder}`,
        paceOrSpeed: newStageForm.paceOrSpeed.trim() || '5:00 min/km',
        paceMinutes,
        heartRate: hr,
        lactateMmol: lac,
        rpe: parseInt(newStageForm.rpe, 10) || 6,
      },
    ]);
    setNewStageForm((prev) => ({ ...prev, label: '' }));
  };

  const handleApplyLactateToFormAndSave = async () => {
    if (!lactateResult.lt2Hr || !coachProfile) return;
    const targetAthId = lactateAthleteId || athletes[0]?.id || '';

    setRaceForm((prev) => ({
      ...prev,
      athleteId: targetAthId || prev.athleteId,
      lthr: String(lactateResult.lt2Hr),
      lt1Hr: lactateResult.lt1Hr ? String(lactateResult.lt1Hr) : '',
      lt2Hr: String(lactateResult.lt2Hr),
      targetCarbsPerHour: String(lactateResult.recommendedMaxCarbsPerHour),
    }));

    const newRecord: SavedLactateTest = {
      id: crypto.randomUUID(),
      athlete_id: targetAthId,
      test_date: new Date().toISOString().split('T')[0],
      test_type: lactateTestType,
      stages: lactateStages,
      lt1_hr: lactateResult.lt1Hr,
      lt1_pace: lactateResult.lt1Pace,
      lt1_lactate: lactateResult.lt1Lactate,
      lt2_hr: lactateResult.lt2Hr,
      lt2_pace: lactateResult.lt2Pace,
      lt2_lactate: lactateResult.lt2Lactate,
      notes: `Carbs máx recomendados: ${lactateResult.recommendedMaxCarbsPerHour}g HC/h`,
    };

    if (useSupabase && targetAthId) {
      await supabase.from('lactate_tests').insert([
        {
          id: newRecord.id,
          athlete_id: newRecord.athlete_id,
          coach_id: coachProfile.id,
          test_date: newRecord.test_date,
          test_type: newRecord.test_type,
          stages: newRecord.stages,
          lt1_hr: newRecord.lt1_hr,
          lt1_pace: newRecord.lt1_pace,
          lt1_lactate: newRecord.lt1_lactate,
          lt2_hr: newRecord.lt2_hr,
          lt2_pace: newRecord.lt2_pace,
          lt2_lactate: newRecord.lt2_lactate,
          notes: newRecord.notes,
        },
      ]);
      await loadLactateHistoryForAthlete(targetAthId, coachProfile.id, true);
    } else if (targetAthId) {
      saveLocalLactateTest(newRecord);
      await loadLactateHistoryForAthlete(targetAthId, coachProfile.id, false);
    }

    setLactateSavedMsg(
      `Limiares aplicados! LT1: ${lactateResult.lt1Hr} bpm | LT2/LTHR: ${lactateResult.lt2Hr} bpm | Alvo HC: ${lactateResult.recommendedMaxCarbsPerHour}g/h`
    );
  };

  const handleEditRace = (race: Race) => {
    setEditingRaceId(race.id);
    setGpxSummaryMsg(null);
    setFitSummaryMsg(null);
    setFitDiagnostics([]);
    setRaceForm({
      ...raceForm,
      name: race.name,
      date: race.date,
      location: race.location || 'Penacova',
      distance: String(race.distance),
      elevation: String(race.elevation),
      checkpointsInput: (race.checkpointKms || []).join(', '),
      athleteId: race.athleteId || (athletes.length > 0 ? athletes[0].id : ''),
      targetCarbsPerHour: String(race.targetCarbsPerHour),
      maxHeartRate: String(race.maxHeartRate),
      restingHeartRate: String(race.restingHeartRate),
      weeklyKm: race.athleteMetrics?.weeklyKm || raceForm.weeklyKm,
      weeklyHours: race.athleteMetrics?.weeklyHours || raceForm.weeklyHours,
      weeklyDPlus: race.athleteMetrics?.weeklyDPlus || raceForm.weeklyDPlus,
      lthr: race.athleteMetrics?.lthr || raceForm.lthr,
      lt1Hr: race.athleteMetrics?.lt1Hr || '',
      lt2Hr: race.athleteMetrics?.lt2Hr || '',
      flatPace: race.athleteMetrics?.flatPace || raceForm.flatPace,
      uphillPace: race.athleteMetrics?.uphillPace || raceForm.uphillPace,
      downhillPace: race.athleteMetrics?.downhillPace || raceForm.downhillPace,
    });
    setActiveTab('new-race');
  };

  const handleDeleteRace = async (id: string) => {
    if (!confirm('Tem a certeza que deseja eliminar este plano de prova?')) return;
    if (useSupabase && coachProfile) {
      const { error } = await supabase.from('races').delete().eq('id', id);
      if (!error) await loadFromSupabase(coachProfile.id, coachProfile.full_name || '');
    } else {
      setRaces(localStorageService.deleteRace(id));
    }
  };

  const toggleRaceExpand = (raceId: string) => {
    setExpandedRaceIds((prev) => ({ ...prev, [raceId]: !prev[raceId] }));
  };

  const printSingleRace = (raceId: string) => {
    setExpandedRaceIds((prev) => ({ ...prev, [raceId]: true }));
    setTimeout(() => {
      const printContents = document.getElementById(`race-card-${raceId}`)?.innerHTML;
      if (!printContents) return;
      const originalContents = document.body.innerHTML;
      document.body.innerHTML = `<div style="font-family: sans-serif; padding: 20px; color: black; background: white;">${printContents}</div>`;
      window.print();
      document.body.innerHTML = originalContents;
      window.location.reload();
    }, 100);
  };

  const filteredRaces = filterAthleteId === 'all' ? races : races.filter((r) => r.athleteId === filterAthleteId);
  const activeAthleteRace = athleteModeRaceId
    ? races.find((r) => r.id === athleteModeRaceId) || null
    : null;
  const matchedAthlete = activeAthleteRace
    ? athletes.find((a) => a.id === activeAthleteRace.athleteId)
    : undefined;
  let activeAthleteName: string | undefined;
  if (matchedAthlete) {
    activeAthleteName = matchedAthlete.full_name || matchedAthlete.name || undefined;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans print:bg-white print:text-black">
      <nav className="border-b border-slate-800 bg-slate-900/90 backdrop-blur-md fixed top-0 w-full z-50 print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => { setAthleteModeRaceId(null); setView('public'); }}>
            <div className="bg-emerald-500 p-2 rounded-xl">
              <Mountain className="h-5 w-5 text-slate-950" />
            </div>
            <span className="text-lg font-black tracking-wider bg-gradient-to-r from-emerald-400 to-teal-200 bg-clip-text text-transparent">
              TRAILX <span className="text-xs text-emerald-400 font-medium ml-1">COACH</span>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`hidden md:flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full border ${
                useSupabase
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20'
                  : 'bg-amber-500/10 text-amber-300 border-amber-500/20'
              }`}
            >
              <HardDrive className="h-3 w-3" /> {useSupabase ? 'Supabase Ligado' : 'Modo Local'}
            </span>

            {coachProfile ? (
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-400 hidden sm:inline">
                  <strong className="text-slate-200">{coachProfile.full_name}</strong>
                </span>
                <button
                  onClick={handleLogout}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-all"
                >
                  Sair
                </button>
              </div>
            ) : (
              <button
                onClick={() => setView('login')}
                className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-xl shadow-lg transition-all"
              >
                <LogIn className="h-4 w-4" /> Entrar
              </button>
            )}
          </div>
        </div>
      </nav>

      <main className="pt-24 pb-16 px-4 max-w-7xl mx-auto print:p-0">
        {activeAthleteRace ? (
          <AthleteRaceView
            race={activeAthleteRace}
            athleteName={activeAthleteName}
            onBack={() => setAthleteModeRaceId(null)}
          />
        ) : view === 'public' ? (
          <div className="space-y-12 py-12 text-center max-w-3xl mx-auto">
            <span className="px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold rounded-full">
              Plataforma Exclusiva para Treinadores de Trail
            </span>
            <h1 className="text-4xl sm:text-6xl font-black tracking-tight text-white">
              Planos de Prova, Lactato, Nutrição e GPX
            </h1>
            <p className="text-slate-400 text-base sm:text-lg">
              Centralize a preparação e análise pós-prova: leitura de GPX por abastecimentos, curvas de lactato (LT1/LT2), carbo-loading e balanço real.
            </p>
            <div className="flex flex-wrap justify-center gap-4 pt-4">
              <button
                onClick={() => setView('login')}
                className="px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl flex items-center gap-2 transition-all shadow-lg"
              >
                Login Treinador (Supabase) <LogIn className="h-4 w-4" />
              </button>
              <button
                onClick={enterLocalMode}
                className="px-6 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold rounded-xl flex items-center gap-2 transition-all"
              >
                Modo Local <HardDrive className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : view === 'login' ? (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-800 p-6 sm:p-8 rounded-2xl max-w-md w-full shadow-2xl relative space-y-4">
              <button onClick={() => setView('public')} className="absolute top-4 right-4 text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>

              <div className="text-center">
                <h2 className="text-2xl font-bold text-white">Login de Treinador</h2>
                <p className="text-xs text-slate-400 mt-1">Entre com a conta criada no Supabase</p>
              </div>

              {errorMessage && (
                <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-400 text-xs rounded-xl">
                  {errorMessage}
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Email</label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                      placeholder="treinador@trailx.pt"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Palavra-passe</label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                      placeholder="••••••••"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl flex items-center justify-center gap-2 transition-all shadow-lg"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserCheck className="h-4 w-4" />}
                  Entrar no Supabase
                </button>
              </form>

              <button
                type="button"
                onClick={enterLocalMode}
                className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl transition-all"
              >
                Continuar em Modo Local (sem login)
              </button>
            </div>
          </div>
        ) : view === 'coach' && coachProfile ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="md:col-span-1 space-y-2 print:hidden">
              <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl space-y-1.5 sticky top-24 shadow-xl">
                <span className="text-[10px] uppercase tracking-widest text-slate-500 px-3 font-bold block mb-2">Menu Principal</span>

                <button
                  onClick={() => { setActiveTab('athletes-list'); setSelectedAthlete(null); }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-semibold transition-all ${
                    activeTab === 'athletes-list' || activeTab === 'athlete-profile'
                      ? 'bg-emerald-500 text-slate-950 shadow-lg'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <Users className="h-4 w-4" /> Lista de Atletas ({athletes.length})
                </button>

                <button
                  onClick={() => setActiveTab('new-athlete')}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-semibold transition-all ${
                    activeTab === 'new-athlete'
                      ? 'bg-emerald-500 text-slate-950 shadow-lg'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <UserPlus className="h-4 w-4" /> Registar Novo Atleta
                </button>

                <button
                  onClick={() => setActiveTab('races-list')}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-semibold transition-all ${
                    activeTab === 'races-list'
                      ? 'bg-emerald-500 text-slate-950 shadow-lg'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <Trophy className="h-4 w-4" /> Planos & Provas Ativas ({races.length})
                </button>

                <button
                  onClick={() => { setEditingRaceId(null); setGpxSummaryMsg(null); setFitSummaryMsg(null); setFitDiagnostics([]); setActiveTab('new-race'); }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-semibold transition-all ${
                    activeTab === 'new-race'
                      ? 'bg-emerald-500 text-slate-950 shadow-lg'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <Sparkles className="h-4 w-4" /> Criar Nova Prova & GPX
                </button>

                <button
                  onClick={() => { setLactateSavedMsg(null); setActiveTab('lactate'); }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-semibold transition-all ${
                    activeTab === 'lactate'
                      ? 'bg-emerald-500 text-slate-950 shadow-lg'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <FlaskConical className="h-4 w-4" /> Lactato (LT1 / LT2)
                </button>
              </div>
            </div>

            <div className="md:col-span-3 space-y-6">
              {activeTab === 'lactate' && (
                <div className="bg-slate-900 border border-slate-800 p-6 sm:p-8 rounded-2xl space-y-6 shadow-xl">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                    <div>
                      <span className="text-xs uppercase tracking-widest text-emerald-400 font-bold">Fisiologia & Limiares</span>
                      <h2 className="text-xl font-bold text-white flex items-center gap-2">
                        <FlaskConical className="h-5 w-5 text-emerald-400" /> Análise de Curva de Lactato (LT1 & LT2)
                      </h2>
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <select
                        value={lactateAthleteId}
                        onChange={(e) => setLactateAthleteId(e.target.value)}
                        className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                      >
                        {athletes.length === 0 ? (
                          <option value="">Sem atletas</option>
                        ) : (
                          athletes.map((a) => (
                            <option key={a.id} value={a.id}>{a.full_name || a.name}</option>
                          ))
                        )}
                      </select>

                      <select
                        value={lactateTestType}
                        onChange={(e) => setLactateTestType(e.target.value as any)}
                        className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                      >
                        <option value="campo_subida">Teste Campo (Subida)</option>
                        <option value="pista">Teste Pista</option>
                        <option value="passadeira">Passadeira</option>
                        <option value="estimado">Estimado</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-slate-950 p-4 rounded-xl border border-emerald-500/30">
                      <span className="text-[11px] text-emerald-400 uppercase font-bold block">LT1 (Limiar Aeróbio)</span>
                      <p className="text-xl font-black text-white mt-1">
                        {lactateResult.lt1Hr ? `${lactateResult.lt1Hr} bpm` : '—'}
                      </p>
                      <span className="text-xs text-slate-400">
                        Lactato: {lactateResult.lt1Lactate ?? '—'} mmol/L • {lactateResult.lt1Pace ?? ''}
                      </span>
                    </div>

                    <div className="bg-slate-950 p-4 rounded-xl border border-red-500/30">
                      <span className="text-[11px] text-red-400 uppercase font-bold block">LT2 / LTHR (Limiar Anaeróbio)</span>
                      <p className="text-xl font-black text-white mt-1">
                        {lactateResult.lt2Hr ? `${lactateResult.lt2Hr} bpm` : '—'}
                      </p>
                      <span className="text-xs text-slate-400">
                        Lactato: {lactateResult.lt2Lactate ?? '—'} mmol/L • {lactateResult.lt2Pace ?? ''}
                      </span>
                    </div>

                    <div className="bg-slate-950 p-4 rounded-xl border border-teal-500/30">
                      <span className="text-[11px] text-teal-300 uppercase font-bold block">Teto Hidratos Sugerido</span>
                      <p className="text-xl font-black text-white mt-1">
                        {lactateResult.recommendedMaxCarbsPerHour}g HC / hora
                      </p>
                      <span className="text-xs text-slate-400">
                        Base: {lactateResult.baselineLactate} → Pico: {lactateResult.maxLactate} mmol/L
                      </span>
                    </div>
                  </div>

                  <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="border-b border-slate-800 text-slate-400">
                        <tr>
                          <th className="py-3 px-4">Patamar</th>
                          <th className="py-3 px-4">Ritmo / Velocidade</th>
                          <th className="py-3 px-4">FC (bpm)</th>
                          <th className="py-3 px-4">Lactato (mmol/L)</th>
                          <th className="py-3 px-4">RPE</th>
                          <th className="py-3 px-4 text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lactateStages.map((st) => (
                          <tr key={st.id} className="border-b border-slate-900">
                            <td className="py-2.5 px-4 font-semibold text-white">{st.label}</td>
                            <td className="py-2.5 px-4 text-slate-300">{st.paceOrSpeed}</td>
                            <td className="py-2.5 px-4 text-red-400 font-semibold">{st.heartRate} bpm</td>
                            <td className="py-2.5 px-4 text-emerald-400 font-bold">{st.lactateMmol} mmol/L</td>
                            <td className="py-2.5 px-4 text-slate-400">{st.rpe ?? '—'}/10</td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => setLactateStages((prev) => prev.filter((x) => x.id !== st.id))}
                                className="text-red-400 hover:text-red-300 p-1"
                              >
                                <Trash2 className="h-3.5 w-3.5 inline" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 bg-slate-950 p-4 rounded-xl border border-slate-800 items-end">
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-[11px] text-slate-400 mb-1">Patamar</label>
                      <input
                        type="text"
                        placeholder="ex: Patamar 5"
                        value={newStageForm.label}
                        onChange={(e) => setNewStageForm({ ...newStageForm, label: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Ritmo/Vel</label>
                      <input
                        type="text"
                        value={newStageForm.paceOrSpeed}
                        onChange={(e) => setNewStageForm({ ...newStageForm, paceOrSpeed: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">FC (bpm)</label>
                      <input
                        type="number"
                        value={newStageForm.heartRate}
                        onChange={(e) => setNewStageForm({ ...newStageForm, heartRate: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Lactato</label>
                      <input
                        type="text"
                        value={newStageForm.lactateMmol}
                        onChange={(e) => setNewStageForm({ ...newStageForm, lactateMmol: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">RPE (1-10)</label>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={newStageForm.rpe}
                        onChange={(e) => setNewStageForm({ ...newStageForm, rpe: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleAddLactateStage}
                      className="bg-slate-800 hover:bg-slate-700 text-emerald-400 font-bold py-2 px-3 rounded-lg text-xs transition-all"
                    >
                      + Patamar
                    </button>
                  </div>

                  {lactateSavedMsg && (
                    <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs rounded-xl flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" /> {lactateSavedMsg}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={handleApplyLactateToFormAndSave}
                      className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-5 py-3 rounded-xl text-xs flex items-center gap-2 transition-all shadow-lg"
                    >
                      <Sparkles className="h-4 w-4" /> Aplicar LT1/LT2 à Prova & Gravar Teste
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('new-race')}
                      className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-4 py-3 rounded-xl text-xs transition-all"
                    >
                      Ir para Criar/Editar Prova →
                    </button>
                  </div>

                  {lactateHistory.length > 0 && (
                    <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3 pt-4">
                      <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                        Histórico de Testes do Atleta ({lactateHistory.length})
                      </h3>
                      <div className="space-y-2">
                        {lactateHistory.map((item, idx) => {
                          const prev = lactateHistory[idx + 1];
                          const lt2Diff =
                            item.lt2_hr && prev?.lt2_hr ? item.lt2_hr - prev.lt2_hr : null;

                          return (
                            <div
                              key={item.id}
                              className="bg-slate-900 p-3 rounded-lg border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                            >
                              <div className="space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <strong className="text-white">{item.test_date}</strong>
                                  <span className="text-[11px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded">
                                    {item.test_type}
                                  </span>
                                  {lt2Diff !== null && lt2Diff !== 0 && (
                                    <span
                                      className={`text-[11px] font-semibold ${
                                        lt2Diff > 0 ? 'text-emerald-400' : 'text-amber-300'
                                      }`}
                                    >
                                      LT2: {lt2Diff > 0 ? `+${lt2Diff}` : lt2Diff} bpm vs anterior
                                    </span>
                                  )}
                                </div>
                                <p className="text-slate-400">
                                  LT1: <strong className="text-emerald-400">{item.lt1_hr ?? '—'} bpm</strong> ({item.lt1_pace ?? '—'}) •{' '}
                                  LT2: <strong className="text-red-400">{item.lt2_hr ?? '—'} bpm</strong> ({item.lt2_pace ?? '—'})
                                </p>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  if (Array.isArray(item.stages) && item.stages.length > 0) {
                                    setLactateStages(item.stages);
                                    setLactateTestType(item.test_type);
                                    setLactateSavedMsg(`Teste de ${item.test_date} carregado para análise.`);
                                  }
                                }}
                                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-400 rounded-lg text-xs font-semibold self-start sm:self-auto"
                              >
                                Carregar Patamares
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'athlete-profile' && selectedAthlete ? (
                <div className="space-y-6">
                  <div className="bg-slate-900 border border-slate-800 p-6 sm:p-8 rounded-2xl space-y-6 shadow-xl">
                    <button
                      onClick={() => setActiveTab('athletes-list')}
                      className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 mb-2 print:hidden"
                    >
                      <ArrowLeft className="h-4 w-4" /> Voltar à lista de atletas
                    </button>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                      <div>
                        <span className="text-xs uppercase tracking-widest text-emerald-400 font-semibold block mb-1">Perfil Individual</span>
                        <h1 className="text-2xl sm:text-3xl font-black text-white">{selectedAthlete.full_name || selectedAthlete.name}</h1>
                      </div>
                      <button
                        onClick={() => handleDeleteAthlete(selectedAthlete.id)}
                        className="px-4 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all self-start sm:self-auto print:hidden"
                      >
                        <Trash2 className="h-4 w-4" /> Eliminar Atleta
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="bg-slate-950 p-4 rounded-xl border border-slate-800/80">
                        <span className="text-xs text-slate-500 block mb-1">Contacto Telefónico</span>
                        <span className="text-sm font-medium text-white flex items-center gap-2">
                          <Phone className="h-4 w-4 text-emerald-400" /> {selectedAthlete.phone || 'Não definido'}
                        </span>
                      </div>

                      <div className="bg-slate-950 p-4 rounded-xl border border-slate-800/80">
                        <span className="text-xs text-slate-500 block mb-1">Email</span>
                        <span className="text-sm font-medium text-white flex items-center gap-2">
                          <Mail className="h-4 w-4 text-emerald-400" /> {selectedAthlete.email || 'Não definido'}
                        </span>
                      </div>

                      <div className="bg-slate-950 p-4 rounded-xl border border-slate-800/80">
                        <span className="text-xs text-slate-500 block mb-1">Idade & Género</span>
                        <span className="text-sm font-medium text-white flex items-center gap-2">
                          <User className="h-4 w-4 text-emerald-400" /> {selectedAthlete.age ? `${selectedAthlete.age} anos` : '-'} ({selectedAthlete.gender || '-'})
                        </span>
                      </div>

                      <div className="bg-slate-950 p-4 rounded-xl border border-slate-800/80">
                        <span className="text-xs text-slate-500 block mb-1">Peso Atual</span>
                        <span className="text-sm font-medium text-emerald-400 flex items-center gap-2">
                          <Scale className="h-4 w-4" /> {selectedAthlete.weight ? `${selectedAthlete.weight} kg` : 'Não definido'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <h3 className="text-lg font-bold text-white flex items-center gap-2">
                      <Trophy className="h-5 w-5 text-emerald-400" /> Planos de Prova Deste Atleta ({races.filter((r) => r.athleteId === selectedAthlete.id).length})
                    </h3>

                    {races.filter((r) => r.athleteId === selectedAthlete.id).length === 0 ? (
                      <div className="bg-slate-900 border border-slate-800 p-8 rounded-2xl text-center text-slate-500 text-xs">
                        Este atleta ainda não tem nenhum plano de prova associado.
                      </div>
                    ) : (
                      races
                        .filter((r) => r.athleteId === selectedAthlete.id)
                        .map((race) => {
                          const isExpanded = expandedRaceIds[race.id];
                          return (
                            <div key={race.id} id={`race-card-${race.id}`} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer" onClick={() => toggleRaceExpand(race.id)}>
                                <div>
                                  <div className="flex items-center gap-3">
                                    <h4 className="text-xl font-black text-white">{race.name}</h4>
                                    <span className="text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                                      <MapPin className="h-3 w-3" /> {race.location} ({race.date})
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-400 mt-1">
                                    {race.distance} km • {race.elevation}m D+ •{' '}
                                    {race.estimatedTotalTime && <strong className="text-teal-300">Est.: {race.estimatedTotalTime} • </strong>}
                                    <strong className="text-emerald-400">{race.targetCarbsPerHour}g HC/h</strong>
                                  </p>
                                </div>
                                <div className="flex items-center gap-2 print:hidden">
                                  <button
                                    onClick={(e) => { e.stopPropagation(); setAthleteModeRaceId(race.id); }}
                                    className="px-3 py-1.5 bg-teal-500/10 hover:bg-teal-500/20 text-teal-300 rounded-lg text-xs flex items-center gap-1"
                                  >
                                    <Smartphone className="h-3.5 w-3.5" /> Vista Atleta
                                  </button>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); printSingleRace(race.id); }}
                                    className="px-3 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 rounded-lg text-xs flex items-center gap-1"
                                  >
                                    <Printer className="h-3.5 w-3.5" /> PDF
                                  </button>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); handleEditRace(race); }}
                                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs flex items-center gap-1"
                                  >
                                    <Edit2 className="h-3.5 w-3.5" /> Editar
                                  </button>
                                  <button
                                    onClick={(e) => { e.stopPropagation(); handleDeleteRace(race.id); }}
                                    className="px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg text-xs flex items-center gap-1"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" /> Eliminar
                                  </button>
                                </div>
                              </div>

                              {isExpanded && (
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-4 border-t border-slate-800">
                                  {race.planSectors.map((sec, idx) => {
                                    const nut = getSectorNutritionForRace(race, sec, idx);
                                    return (
                                      <div key={idx} className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs space-y-1">
                                        <strong className="text-emerald-400 block">{sec.sector}</strong>
                                        <span className="text-slate-300 block">{sec.distanceKm}</span>
                                        <span className="text-teal-300 block text-[11px]">
                                          Duração: <strong>{sec.estimatedTimeFormatted}</strong> • Passagem: {sec.cumulativeTimeFormatted}
                                        </span>
                                        <p className="text-slate-400 text-[11px]"><strong>Terreno:</strong> {sec.terrain}</p>
                                        <p className="text-red-400 text-[11px]"><strong>FC:</strong> {sec.heartRateZone}</p>
                                        <p className="text-emerald-400 text-[11px]">
                                          <strong>Nutrição:</strong> {nut.totalCarbsGrams}g HC ({nut.practicalMix}) • {nut.totalHydrationMl}ml • {nut.totalSodiumMg}mg Na+
                                        </p>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>
              ) : null}

              {activeTab === 'athletes-list' && (
                <div className="bg-slate-900 border border-slate-800 p-6 sm:p-8 rounded-2xl space-y-6 shadow-xl">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                    <div>
                      <span className="text-xs uppercase tracking-widest text-emerald-400 font-bold">Gestão de Equipa</span>
                      <h2 className="text-xl font-bold text-white">Lista de Atletas ({athletes.length})</h2>
                    </div>
                    <button
                      onClick={() => setActiveTab('new-athlete')}
                      className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-all"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Adicionar Atleta
                    </button>
                  </div>

                  {athletes.length === 0 ? (
                    <div className="p-12 text-center text-slate-500 text-xs italic">
                      Ainda não tem atletas registados. Clique em &quot;Adicionar Atleta&quot; para começar.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {athletes.map((ath) => (
                        <div
                          key={ath.id}
                          onClick={() => { setSelectedAthlete(ath); setActiveTab('athlete-profile'); }}
                          className="bg-slate-950 hover:bg-slate-800/80 border border-slate-800 p-4 rounded-xl space-y-2 cursor-pointer transition-all group shadow"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-white group-hover:text-emerald-400 transition-colors">
                              {ath.full_name || ath.name}
                            </span>
                            <ChevronRight className="h-4 w-4 text-slate-500 group-hover:text-emerald-400 transition-transform group-hover:translate-x-1" />
                          </div>
                          <div className="text-xs text-slate-400 flex items-center gap-3 pt-1 border-t border-slate-900">
                            {ath.age && <span>{ath.age} anos</span>}
                            {ath.gender && <span>• {ath.gender}</span>}
                            {ath.weight && <span className="text-emerald-400 font-medium">• {ath.weight} kg</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'new-athlete' && (
                <div className="bg-slate-900 border border-slate-800 p-6 sm:p-8 rounded-2xl space-y-6 shadow-xl max-w-2xl mx-auto">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                    <div>
                      <span className="text-xs uppercase tracking-widest text-emerald-400 font-bold">Novo Registo</span>
                      <h2 className="text-xl font-bold text-white">Registar Novo Atleta</h2>
                    </div>
                    <button onClick={() => setActiveTab('athletes-list')} className="text-xs text-slate-400 hover:text-white">← Voltar</button>
                  </div>

                  <form onSubmit={handleAddAthlete} className="space-y-4">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Nome Completo *</label>
                      <input
                        type="text"
                        required
                        placeholder="ex: João Silva"
                        value={newAthlete.name}
                        onChange={(e) => setNewAthlete({ ...newAthlete, name: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Email</label>
                        <input
                          type="email"
                          placeholder="atleta@email.com"
                          value={newAthlete.email}
                          onChange={(e) => setNewAthlete({ ...newAthlete, email: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Contacto Telefónico</label>
                        <input
                          type="tel"
                          placeholder="912 345 678"
                          value={newAthlete.phone}
                          onChange={(e) => setNewAthlete({ ...newAthlete, phone: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Data de Nascimento</label>
                        <input
                          type="date"
                          value={newAthlete.birthDate}
                          onChange={(e) => handleBirthDateChange(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Idade</label>
                        <input
                          type="number"
                          placeholder="ex: 32"
                          value={newAthlete.age}
                          onChange={(e) => setNewAthlete({ ...newAthlete, age: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Género</label>
                        <select
                          value={newAthlete.gender}
                          onChange={(e) => setNewAthlete({ ...newAthlete, gender: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                        >
                          <option value="Masculino">Masculino</option>
                          <option value="Feminino">Feminino</option>
                          <option value="Outro">Outro</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Peso Atual (kg) - *Essencial para Carbo-loading*</label>
                      <input
                        type="number"
                        step="0.1"
                        placeholder="ex: 68.5"
                        value={newAthlete.weight}
                        onChange={(e) => setNewAthlete({ ...newAthlete, weight: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={addingAthlete}
                      className="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-3 rounded-xl text-xs flex items-center justify-center gap-2 transition-all shadow-lg"
                    >
                      {addingAthlete ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                      Gravar Atleta
                    </button>
                  </form>
                </div>
              )}

              {activeTab === 'new-race' && (
                <div className="bg-slate-900 border border-slate-800 p-6 sm:p-8 rounded-2xl space-y-8 shadow-xl">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                    <div>
                      <span className="text-xs uppercase tracking-widest text-emerald-400 font-bold">GPX, Abastecimentos & Estratégia</span>
                      <h2 className="text-xl font-bold text-white">
                        {editingRaceId ? 'Editar Prova & Estratégia' : 'Criar Nova Prova & Estratégia'}
                      </h2>
                    </div>
                    <button onClick={() => setActiveTab('races-list')} className="text-xs text-slate-400 hover:text-white">← Voltar</button>
                  </div>

                  <form onSubmit={handleSaveRace} className="space-y-8">
                    <div className="space-y-4">
                      <h3 className="text-sm font-bold text-emerald-400 uppercase tracking-wide flex items-center gap-2">
                        <Trophy className="h-4 w-4" /> 1. Detalhes da Prova, Abastecimentos & GPX
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs text-slate-400 mb-1">Nome da Prova *</label>
                          <input
                            type="text"
                            required
                            placeholder="ex: Penacova Trail Centro"
                            value={raceForm.name}
                            onChange={(e) => setRaceForm({ ...raceForm, name: e.target.value })}
                            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs text-slate-400 mb-1">Atleta Destinatário *</label>
                          <select
                            value={raceForm.athleteId}
                            onChange={(e) => setRaceForm({ ...raceForm, athleteId: e.target.value })}
                            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                          >
                            {athletes.length === 0 ? (
                              <option value="">Adicione primeiro um atleta</option>
                            ) : (
                              athletes.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.full_name || a.name} {a.weight ? `(${a.weight}kg)` : ''}
                                </option>
                              ))
                            )}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs text-slate-400 mb-1">Localidade da Prova (Meteorologia)</label>
                          <div className="relative">
                            <MapPin className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                            <input
                              type="text"
                              required
                              placeholder="ex: Penacova"
                              value={raceForm.location}
                              onChange={(e) => setRaceForm({ ...raceForm, location: e.target.value })}
                              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs text-slate-400 mb-1">Data da Prova</label>
                          <div className="relative">
                            <Calendar className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                            <input
                              type="date"
                              value={raceForm.date}
                              onChange={(e) => setRaceForm({ ...raceForm, date: e.target.value })}
                              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs text-slate-400 mb-1">Distância Total (km) *</label>
                          <input
                            type="number"
                            step="0.1"
                            required
                            placeholder="ex: 46.0"
                            value={raceForm.distance}
                            onChange={(e) => setRaceForm({ ...raceForm, distance: e.target.value })}
                            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                          />
                        </div>

                        <div>
                          <label className="block text-xs text-slate-400 mb-1">Desnível Positivo D+ (m)</label>
                          <input
                            type="number"
                            placeholder="ex: 1777"
                            value={raceForm.elevation}
                            onChange={(e) => setRaceForm({ ...raceForm, elevation: e.target.value })}
                            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs text-slate-400 mb-1 flex items-center gap-1.5">
                          <Flag className="h-3.5 w-3.5 text-emerald-400" /> Km dos Abastecimentos / Checkpoints (separados por vírgula)
                        </label>
                        <input
                          type="text"
                          placeholder="ex: 12, 25, 38 (deixe vazio para divisão automática 25% / 65% / 100%)"
                          value={raceForm.checkpointsInput}
                          onChange={(e) => setRaceForm({ ...raceForm, checkpointsInput: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-400 mb-1">Ficheiro GPX do Percurso (Preenche automaticamente Km e D+)</label>
                        <input
                          type="file"
                          accept=".gpx"
                          onChange={handleGpxFileUpload}
                          className="block w-full text-xs text-slate-400 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-slate-800 file:text-emerald-400 cursor-pointer"
                        />
                        {gpxSummaryMsg && (
                          <p className="text-xs text-emerald-400 mt-2 flex items-center gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5" /> {gpxSummaryMsg}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="bg-slate-950 p-5 rounded-2xl border border-emerald-500/30 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-bold text-emerald-400 uppercase tracking-wide flex items-center gap-1.5">
                            <Zap className="h-4 w-4" /> 2. Opcional: Importar Ficheiros de Treino (.FIT ou .GZ)
                          </h3>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Carregue ficheiros de treino para calibrar ritmos, FC e volumes.
                          </p>
                        </div>
                        <label className="cursor-pointer bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2">
                          <FileSpreadsheet className="h-4 w-4" /> Selecionar .FIT / .GZ
                          <input
                            type="file"
                            multiple
                            accept=".fit,.gz"
                            onChange={handleActivityFilesUpload}
                            className="hidden"
                          />
                        </label>
                      </div>

                      {analyzingActivity && (
                        <div className="flex items-center gap-3 text-xs text-emerald-400 py-2">
                          <Loader2 className="h-4 w-4 animate-spin" /> A analisar ficheiros...
                        </div>
                      )}

                      {activityFiles.length > 0 && !analyzingActivity && (
                        <div className="flex flex-wrap gap-2 pt-2">
                          {activityFiles.map((f, i) => (
                            <span key={i} className="text-xs bg-slate-900 text-slate-300 border border-slate-800 px-3 py-1 rounded-lg flex items-center gap-1">
                              <CheckCircle2 className="h-3 w-3 text-emerald-400" /> {f.name}
                            </span>
                          ))}
                        </div>
                      )}

                      {fitSummaryMsg && !analyzingActivity && (
                        <p className="text-xs text-emerald-400 pt-1 flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5" /> {fitSummaryMsg}
                        </p>
                      )}

                      {fitDiagnostics.length > 0 && !analyzingActivity && (
                        <div className="space-y-1.5 pt-2 border-t border-slate-900">
                          {fitDiagnostics.map((d, i) => (
                            <div
                              key={i}
                              className={`text-[11px] px-3 py-1.5 rounded-lg flex items-center justify-between gap-2 ${
                                d.ok
                                  ? 'bg-slate-900 text-slate-300 border border-slate-800'
                                  : 'bg-red-500/10 text-red-300 border border-red-500/20'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 font-medium">
                                {d.ok ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                                ) : (
                                  <AlertCircle className="h-3.5 w-3.5 text-red-400 shrink-0" />
                                )}
                                {d.fileName}
                              </span>
                              <span>
                                {d.ok
                                  ? `${d.distanceKm} km • ${d.hours}h • +${d.ascentM}m D+${d.maxHr ? ` • FC Máx ${d.maxHr}` : ''}`
                                  : d.reason || 'Sem dados válidos'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-6 pt-2">
                      <h3 className="text-sm font-bold text-emerald-400 uppercase tracking-wide flex items-center gap-2 border-t border-slate-800 pt-6">
                        <Activity className="h-4 w-4" /> 3. Perfil Fisiológico, Lactato & Ritmos
                      </h3>

                      <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-4">
                        <span className="text-xs font-bold text-red-400 uppercase tracking-wider block flex items-center gap-1.5">
                          <Heart className="h-3.5 w-3.5" /> Frequência Cardíaca, Limiares (LT1/LT2) & Nutrição
                        </span>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">FC Repouso (bpm)</label>
                            <input
                              type="number"
                              value={raceForm.restingHeartRate}
                              onChange={(e) => setRaceForm({ ...raceForm, restingHeartRate: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">FC Máxima (bpm)</label>
                            <input
                              type="number"
                              value={raceForm.maxHeartRate}
                              onChange={(e) => setRaceForm({ ...raceForm, maxHeartRate: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-emerald-400 mb-1">LT1 (bpm)</label>
                            <input
                              type="number"
                              placeholder="ex: 148"
                              value={raceForm.lt1Hr}
                              onChange={(e) => setRaceForm({ ...raceForm, lt1Hr: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-red-400 mb-1">LTHR / LT2 (bpm)</label>
                            <input
                              type="number"
                              value={raceForm.lthr}
                              onChange={(e) => setRaceForm({ ...raceForm, lthr: e.target.value, lt2Hr: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-900">
                          <div>
                            <label className="block text-[11px] text-emerald-400 mb-1">Alvo Hidratos (g HC/h)</label>
                            <input
                              type="number"
                              value={raceForm.targetCarbsPerHour}
                              onChange={(e) => setRaceForm({ ...raceForm, targetCarbsPerHour: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Ritmo em Plano</label>
                            <input
                              type="text"
                              value={raceForm.flatPace}
                              onChange={(e) => setRaceForm({ ...raceForm, flatPace: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Ritmo em Subida</label>
                            <input
                              type="text"
                              value={raceForm.uphillPace}
                              onChange={(e) => setRaceForm({ ...raceForm, uphillPace: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-3.5 rounded-xl text-xs transition-all flex items-center justify-center gap-2 shadow-lg"
                    >
                      <Sparkles className="h-4 w-4" />
                      {editingRaceId ? 'Guardar Alterações da Prova' : 'Gravar Plano de Prova'}
                    </button>
                  </form>
                </div>
              )}

              {activeTab === 'races-list' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-800 pb-4 print:hidden">
                    <div>
                      <span className="text-xs uppercase tracking-widest text-emerald-400 font-bold">Relatório & Histórico</span>
                      <h2 className="text-xl font-bold text-white">Planos de Prova Ativos ({filteredRaces.length})</h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        value={filterAthleteId}
                        onChange={(e) => setFilterAthleteId(e.target.value)}
                        className="bg-slate-900 border border-slate-800 text-slate-200 text-xs rounded-xl px-3 py-2"
                      >
                        <option value="all">Filtrar por Atleta: Todos</option>
                        {athletes.map((a) => (
                          <option key={a.id} value={a.id}>{a.full_name || a.name}</option>
                        ))}
                      </select>

                      <button
                        onClick={() => { setEditingRaceId(null); setGpxSummaryMsg(null); setFitSummaryMsg(null); setFitDiagnostics([]); setActiveTab('new-race'); }}
                        className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 transition-all"
                      >
                        <Sparkles className="h-3.5 w-3.5" /> Nova Prova
                      </button>
                    </div>
                  </div>

                  {filteredRaces.length === 0 ? (
                    <div className="bg-slate-900 border border-slate-800 p-12 rounded-2xl text-center text-slate-500 text-xs">
                      Nenhuma prova encontrada. Clique em &quot;Nova Prova&quot; para criar o primeiro guião.
                    </div>
                  ) : (
                    filteredRaces.map((race) => {
                      const assignedAthlete = athletes.find((a) => a.id === race.athleteId);
                      const isExpanded = expandedRaceIds[race.id];
                      const gearList = race.gearChecklist || DEFAULT_GEAR;
                      const checkedCount = gearList.filter((g) => g.checked).length;
                      const sectorNutritionList = (race.planSectors || []).map((sec, idx) =>
                        getSectorNutritionForRace(race, sec, idx)
                      );
                      const raceNutritionSummary = summarizeDuringRacePlan(sectorNutritionList);

                      return (
                        <div key={race.id} id={`race-card-${race.id}`} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 shadow-xl print:bg-white print:text-black print:border-none print:shadow-none">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4 print:border-slate-300">
                            <div className="cursor-pointer flex-1" onClick={() => toggleRaceExpand(race.id)}>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-2xl font-black text-white print:text-slate-900">{race.name}</h3>
                                <span className="text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                                  Atleta: {assignedAthlete?.full_name || assignedAthlete?.name || 'Geral'}
                                </span>
                                {race.athleteMetrics?.lt1Hr && (
                                  <span className="text-[11px] bg-teal-500/10 text-teal-300 border border-teal-500/20 px-2 py-0.5 rounded-full">
                                    LT1: {race.athleteMetrics.lt1Hr} bpm
                                  </span>
                                )}
                                {race.postRaceReview?.actualTotalTime && (
                                  <span className="text-[11px] bg-amber-500/10 text-amber-300 border border-amber-500/20 px-2 py-0.5 rounded-full">
                                    Concluída: {race.postRaceReview.actualTotalTime}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-4 print:text-slate-600">
                                <span><MapPin className="inline h-3 w-3 mr-1 text-emerald-400" />{race.location} ({race.date})</span>
                                <span><Mountain className="inline h-3 w-3 mr-1" />{race.distance} km • {race.elevation}m D+</span>
                                {race.estimatedTotalTime && (
                                  <span className="text-teal-300 font-medium"><Clock className="inline h-3 w-3 mr-1" />Tempo Est.: {race.estimatedTotalTime}</span>
                                )}
                                <span><Apple className="inline h-3 w-3 mr-1 text-emerald-400" />{race.targetCarbsPerHour}g HC/h</span>
                                <span><Heart className="inline h-3 w-3 mr-1 text-red-400" />LTHR {race.athleteMetrics?.lthr || '—'} bpm</span>
                              </p>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap print:hidden">
                              <button
                                onClick={() => setAthleteModeRaceId(race.id)}
                                className="px-3 py-1.5 bg-teal-500/10 hover:bg-teal-500/20 text-teal-300 rounded-lg text-xs flex items-center gap-1"
                              >
                                <Smartphone className="h-3.5 w-3.5" /> Vista Atleta
                              </button>
                              <button
                                onClick={() => printSingleRace(race.id)}
                                className="px-3 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 rounded-lg text-xs flex items-center gap-1"
                              >
                                <Printer className="h-3.5 w-3.5" /> PDF
                              </button>
                              <button
                                onClick={() => toggleRaceExpand(race.id)}
                                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs flex items-center gap-1"
                              >
                                {isExpanded ? 'Ocultar' : 'Abrir'} <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                              </button>
                              <button
                                onClick={() => handleEditRace(race)}
                                className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteRace(race.id)}
                                className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg text-xs"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {(isExpanded || (typeof window !== 'undefined' && window.matchMedia('print').matches)) && (
                            <div className="space-y-6 animate-fadeIn">
                              {race.weatherEstimate && (
                                <div className="bg-slate-950 p-4 rounded-xl border border-blue-500/30 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                                  <div className="flex items-center gap-2.5">
                                    <CloudSun className="h-6 w-6 text-blue-400" />
                                    <div>
                                      <span className="text-xs font-bold text-blue-400 uppercase tracking-wide block">Meteorologia em {race.location}</span>
                                      <span className="text-xs text-slate-300">
                                        {race.weatherEstimate.condition} • Vento: {race.weatherEstimate.wind} • Humidade: {race.weatherEstimate.humidity}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="text-xs bg-blue-500/10 text-blue-300 border border-blue-500/20 px-3 py-1.5 rounded-lg">
                                    <strong>{race.weatherEstimate.tempMin} / {race.weatherEstimate.tempMax}</strong>
                                  </div>
                                </div>
                              )}

                              {race.preRaceNutrition && (
                                <div className="bg-slate-950 p-5 rounded-xl border border-emerald-500/30 space-y-3">
                                  <h4 className="text-xs font-bold text-emerald-400 uppercase tracking-wide flex items-center gap-2">
                                    <Apple className="h-4 w-4" /> Carbo-Loading Pré-Prova
                                  </h4>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                                    <div className="bg-slate-900 p-3 rounded-lg border border-slate-800">
                                      <strong className="text-emerald-400 block mb-1">3 Dias Antes (-3)</strong>
                                      <span className="text-slate-300">{race.preRaceNutrition.dayMinus3}</span>
                                    </div>
                                    <div className="bg-slate-900 p-3 rounded-lg border border-slate-800">
                                      <strong className="text-emerald-400 block mb-1">2 Dias Antes (-2)</strong>
                                      <span className="text-slate-300">{race.preRaceNutrition.dayMinus2}</span>
                                    </div>
                                    <div className="bg-slate-900 p-3 rounded-lg border border-slate-800">
                                      <strong className="text-emerald-400 block mb-1">Véspera (-1)</strong>
                                      <span className="text-slate-300">{race.preRaceNutrition.dayMinus1}</span>
                                    </div>
                                    <div className="bg-slate-900 p-3 rounded-lg border border-slate-800">
                                      <strong className="text-emerald-400 block mb-1">Manhã da Prova</strong>
                                      <span className="text-slate-300">{race.preRaceNutrition.raceMorning}</span>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Resumo Global Durante a Prova */}
                              <div className="bg-slate-950 p-4 rounded-xl border border-teal-500/30 space-y-3">
                                <h4 className="text-xs font-bold text-teal-300 uppercase tracking-wide flex items-center gap-2">
                                  <Droplets className="h-4 w-4" /> Resumo de Nutrição Durante a Prova
                                </h4>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                                  <div className="bg-slate-900 p-3 rounded-lg border border-slate-800">
                                    <span className="text-[11px] text-slate-400 block">Hidratos Totais</span>
                                    <strong className="text-base font-black text-emerald-400">{raceNutritionSummary.totalCarbsGrams}g HC</strong>
                                  </div>
                                  <div className="bg-slate-900 p-3 rounded-lg border border-slate-800">
                                    <span className="text-[11px] text-slate-400 block">Líquidos Totais</span>
                                    <strong className="text-base font-black text-blue-300">{raceNutritionSummary.totalHydrationLiters} L</strong>
                                  </div>
                                  <div className="bg-slate-900 p-3 rounded-lg border border-slate-800">
                                    <span className="text-[11px] text-slate-400 block">Sódio Total</span>
                                    <strong className="text-base font-black text-amber-300">{raceNutritionSummary.totalSodiumMg} mg</strong>
                                  </div>
                                  <div className="bg-slate-900 p-3 rounded-lg border border-slate-800">
                                    <span className="text-[11px] text-slate-400 block">Equivalente Géis (25g)</span>
                                    <strong className="text-base font-black text-teal-300">~{raceNutritionSummary.estimatedGels25g} un.</strong>
                                  </div>
                                </div>
                              </div>

                              {/* Cartões por Troço com Nutrição Detalhada */}
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                {race.planSectors.map((sec, idx) => {
                                  const nut = sectorNutritionList[idx];
                                  return (
                                    <div key={idx} className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2.5 text-xs">
                                      <span className="font-bold text-emerald-400 uppercase tracking-wider block">{sec.sector}</span>
                                      <div className="text-slate-200 font-semibold">{sec.distanceKm}</div>
                                      {sec.estimatedTimeFormatted && (
                                        <div className="text-[11px] text-teal-300 font-semibold">
                                          Troço: {sec.estimatedTimeFormatted} • ETA: {sec.cumulativeTimeFormatted}
                                        </div>
                                      )}
                                      <div className="space-y-1.5 pt-2 border-t border-slate-900">
                                        <div><span className="text-slate-500 block">Altimetria</span><span className="text-slate-200">{sec.terrain}</span></div>
                                        <div><span className="text-slate-500 block">FC Alvo</span><span className="text-red-400 font-medium">{sec.heartRateZone}</span></div>
                                        <div>
                                          <span className="text-slate-500 block">Nutrição no Troço</span>
                                          <span className="text-emerald-400 font-semibold block">
                                            {nut.totalCarbsGrams}g HC ({nut.targetCarbsPerHour}g/h • cada {nut.intakeEveryMinutes} min)
                                          </span>
                                          <span className="text-blue-300 font-medium block">
                                            {nut.totalHydrationMl} ml ({nut.hydrationMlPerHour} ml/h) • {nut.totalSodiumMg} mg Na+
                                          </span>
                                        </div>
                                        <div className="bg-slate-900/80 p-2 rounded-lg border border-slate-800 text-[11px] text-slate-300 space-y-1">
                                          <strong className="text-emerald-300 block">Execução: {nut.practicalMix}</strong>
                                          <p className="text-slate-400">{nut.stomachNote}</p>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>

                              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3 print:hidden">
                                <div className="flex items-center justify-between">
                                  <h4 className="text-xs font-bold text-emerald-400 uppercase flex items-center gap-1.5">
                                    <ClipboardCheck className="h-4 w-4" /> Checklist Material Obrigatório ({checkedCount}/{gearList.length})
                                  </h4>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  {gearList.map((g) => (
                                    <label
                                      key={g.id}
                                      onClick={() => toggleGearItem(race, g.id)}
                                      className="flex items-center gap-2.5 text-xs bg-slate-900 p-2.5 rounded-lg border border-slate-800 cursor-pointer hover:border-slate-700"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={g.checked}
                                        onChange={() => {}}
                                        className="rounded accent-emerald-500"
                                      />
                                      <span className={g.checked ? 'line-through text-slate-500' : 'text-slate-200'}>
                                        {g.item}
                                      </span>
                                    </label>
                                  ))}
                                </div>
                              </div>

                              <DropBagSection race={race} onAddBag={handleAddDropBag} />

                              <PostRaceReviewSection race={race} onSaveReview={handleSavePostRaceReview} />
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function DropBagSection({
  race,
  onAddBag,
}: {
  race: Race;
  onAddBag: (race: Race, km: string, station: string, items: string) => Promise<void>;
}) {
  const [km, setKm] = useState('');
  const [station, setStation] = useState('');
  const [items, setItems] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onAddBag(race, km, station, items);
    setKm('');
    setStation('');
    setItems('');
  };

  return (
    <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3 print:hidden">
      <h4 className="text-xs font-bold text-teal-300 uppercase flex items-center gap-1.5">
        <Backpack className="h-4 w-4" /> Drop Bags / Postos de Assistência
      </h4>

      {(race.dropBags || []).length > 0 && (
        <div className="space-y-2">
          {(race.dropBags || []).map((b) => (
            <div key={b.id} className="text-xs bg-slate-900 p-2.5 rounded-lg border border-slate-800 flex flex-wrap justify-between gap-2">
              <span>
                <strong className="text-emerald-400">Km {b.km}</strong> — <strong className="text-white">{b.stationName}</strong>
              </span>
              <span className="text-slate-300">{b.itemsToLeave}</span>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
        <input
          type="number"
          step="0.1"
          placeholder="Km (ex: 24)"
          value={km}
          onChange={(e) => setKm(e.target.value)}
          className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
        />
        <input
          type="text"
          placeholder="Posto / Saco (ex: Saco Vida)"
          value={station}
          onChange={(e) => setStation(e.target.value)}
          className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
        />
        <input
          type="text"
          placeholder="O que deixar (ex: meias + 4 géis)"
          value={items}
          onChange={(e) => setItems(e.target.value)}
          className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
        />
        <button
          type="submit"
          className="bg-slate-800 hover:bg-slate-700 text-emerald-400 font-bold py-1.5 px-3 rounded-lg text-xs"
        >
          + Adicionar Assistência
        </button>
      </form>
    </div>
  );
}

function PostRaceReviewSection({
  race,
  onSaveReview,
}: {
  race: Race;
  onSaveReview: (
    race: Race,
    review: {
      actualTotalTime: string;
      stomachRating: number;
      legsRating: number;
      pacingRating: number;
      notes: string;
    }
  ) => Promise<void>;
}) {
  const existing = race.postRaceReview;
  const [actualTotalTime, setActualTotalTime] = useState(existing?.actualTotalTime || '');
  const [stomachRating, setStomachRating] = useState<number>(existing?.stomachRating || 4);
  const [legsRating, setLegsRating] = useState<number>(existing?.legsRating || 4);
  const [pacingRating, setPacingRating] = useState<number>(existing?.pacingRating || 4);
  const [notes, setNotes] = useState(existing?.notes || '');
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveReview(race, {
      actualTotalTime: actualTotalTime.trim(),
      stomachRating,
      legsRating,
      pacingRating,
      notes: notes.trim(),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-4 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-bold text-amber-300 uppercase flex items-center gap-1.5">
          <Trophy className="h-4 w-4" /> Balanço Pós-Prova (Previsto vs. Realizado)
        </h4>
        <div className="text-[11px] text-slate-400">
          Tempo Previsto: <strong className="text-teal-300">{race.estimatedTotalTime || '—'}</strong>
          {actualTotalTime && (
            <>
              {' '}• Realizado: <strong className="text-white">{actualTotalTime}</strong>
            </>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Tempo Real (ex: 6h42m)</label>
            <input
              type="text"
              placeholder="ex: 6h42m"
              value={actualTotalTime}
              onChange={(e) => setActualTotalTime(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Estômago / GI (1-5)</label>
            <select
              value={stomachRating}
              onChange={(e) => setStomachRating(Number(e.target.value))}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              <option value={1}>1 - Problemas GI graves</option>
              <option value={2}>2 - Desconforto frequente</option>
              <option value={3}>3 - Aceitável / ajustável</option>
              <option value={4}>4 - Boa tolerância</option>
              <option value={5}>5 - Impecável</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Pernas / Fadiga (1-5)</label>
            <select
              value={legsRating}
              onChange={(e) => setLegsRating(Number(e.target.value))}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              <option value={1}>1 - Bloqueio / cãibras severas</option>
              <option value={2}>2 - Muito pesadas cedo</option>
              <option value={3}>3 - Fadiga normal de prova</option>
              <option value={4}>4 - Bons sinais até ao fim</option>
              <option value={5}>5 - Fortíssimas do início ao fim</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Gestão Ritmo (1-5)</label>
            <select
              value={pacingRating}
              onChange={(e) => setPacingRating(Number(e.target.value))}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
            >
              <option value={1}>1 - Quebrou muito</option>
              <option value={2}>2 - Começou demasiado forte</option>
              <option value={3}>3 - Razoável</option>
              <option value={4}>4 - Bem gerido</option>
              <option value={5}>5 - Execução cirúrgica</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Notas Pós-Prova & Ajustes Futuros</label>
          <textarea
            rows={2}
            placeholder="ex: Hidratos bem tolerados até aos 30 km; falta de força nas descidas finais; rever ritmo de descida e hidratação no calor."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white"
          />
        </div>

        <div className="flex items-center justify-between gap-3">
          {savedNotice ? (
            <span className="text-xs text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5" /> Balanço pós-prova guardado!
            </span>
          ) : (
            <span className="text-[11px] text-slate-500">
              Alvo definido: {race.targetCarbsPerHour}g HC/h • LTHR {race.athleteMetrics?.lthr || '—'} bpm
            </span>
          )}

          <button
            type="submit"
            className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold py-1.5 px-4 rounded-lg text-xs transition-all"
          >
            Guardar Balanço
          </button>
        </div>
      </form>
    </div>
  );
}
