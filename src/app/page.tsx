'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect } from 'react';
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
  Zap,
  Heart,
  CloudSun,
  Calendar,
  Printer,
  Clock,
  HardDrive
} from 'lucide-react';
import { Race } from '../types/trailx';
import { analyzeGPX, buildRaceSectorsFromGPX } from '../lib/gpx-analyzer';
import { parseActivityFiles } from '../lib/fit-analyzer';
import { fetchWeatherEstimate } from '../lib/weather';
import { generatePreRaceNutrition } from '../lib/nutrition';
import { localStorageService, LocalAthlete } from '../lib/storage';

export default function CoachDashboard() {
  const [view, setView] = useState<'public' | 'login' | 'coach'>('public');
  const [activeTab, setActiveTab] = useState<'athletes-list' | 'new-athlete' | 'athlete-profile' | 'races-list' | 'new-race'>('athletes-list');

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
  const [analyzingActivity, setAnalyzingActivity] = useState(false);

  useEffect(() => {
    const existingSession = localStorageService.getCoachSession();
    if (existingSession) {
      enterLocalMode();
    }
  }, []);

  const enterLocalMode = () => {
    const coach = localStorageService.loginLocal();
    setCoachProfile(coach);
    const loadedAthletes = localStorageService.getAthletes();
    const loadedRaces = localStorageService.getRaces();
    setAthletes(loadedAthletes);
    setRaces(loadedRaces);
    if (loadedAthletes.length > 0) {
      setRaceForm((prev) => ({ ...prev, athleteId: prev.athleteId || loadedAthletes[0].id }));
    }
    setView('coach');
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

  const handleAddAthlete = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAthlete.name || !coachProfile) return;
    setAddingAthlete(true);

    try {
      const athlete: LocalAthlete = {
        id: crypto.randomUUID(),
        name: newAthlete.name,
        full_name: newAthlete.name,
        email: newAthlete.email || null,
        phone: newAthlete.phone || null,
        birth_date: newAthlete.birthDate || null,
        age: newAthlete.age ? parseInt(newAthlete.age) : null,
        gender: newAthlete.gender,
        weight: newAthlete.weight ? parseFloat(newAthlete.weight) : null,
        role: 'athlete',
        coach_id: coachProfile.id
      };

      const updated = localStorageService.saveAthlete(athlete);
      setAthletes(updated);
      if (!raceForm.athleteId) {
        setRaceForm((prev) => ({ ...prev, athleteId: athlete.id }));
      }
      setNewAthlete({ name: '', email: '', phone: '', birthDate: '', age: '', gender: 'Masculino', weight: '' });
      setActiveTab('athletes-list');
    } finally {
      setAddingAthlete(false);
    }
  };

  const handleDeleteAthlete = (athleteId: string) => {
    if (!confirm('Tem a certeza que deseja remover este atleta?')) return;
    const updated = localStorageService.deleteAthlete(athleteId);
    setAthletes(updated);
    if (selectedAthlete?.id === athleteId) {
      setSelectedAthlete(null);
      setActiveTab('athletes-list');
    }
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);
    setTimeout(() => {
      setLoading(false);
      enterLocalMode();
    }, 250);
  };

  const handleLogout = () => {
    localStorageService.logoutLocal();
    setCoachProfile(null);
    setView('public');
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
        elevation: String(stats.totalElevationGain)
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

    try {
      const summary = await parseActivityFiles(files);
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
          downhillPace: summary.downhillPace
        }));
        setFitSummaryMsg(
          `${summary.filesProcessed} treino(s) lido(s): ${summary.totalSampleKm} km, +${summary.totalSampleDPlus}m D+, Ritmo médio ${summary.avgPace}, FC Máx ${summary.maxHeartRate} bpm`
        );
      } else {
        setFitSummaryMsg('Não foi possível extrair sessões válidas deste(s) ficheiro(s) .FIT/.GZ.');
      }
    } catch (err) {
      console.error('Erro ao processar ficheiros:', err);
      setFitSummaryMsg('Erro técnico ao interpretar os ficheiros .FIT.');
    } finally {
      setAnalyzingActivity(false);
    }
  };

  const handleSaveRace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!raceForm.name || !raceForm.distance || !coachProfile) return;

    let targetAthleteId = raceForm.athleteId;
    if (!targetAthleteId && athletes.length > 0) {
      targetAthleteId = athletes[0].id;
    }

    const dist = parseFloat(raceForm.distance);
    const elev = parseInt(raceForm.elevation) || 0;
    const carbs = parseInt(raceForm.targetCarbsPerHour) || 60;
    const maxHR = parseInt(raceForm.maxHeartRate) || 185;
    const restHR = parseInt(raceForm.restingHeartRate) || 50;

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
        downhillPace: raceForm.downhillPace
      },
      gpxText: gpxTextContent
    });

    const assignedAth = athletes.find((a) => a.id === targetAthleteId);
    const athWeight = assignedAth?.weight ? Number(assignedAth.weight) : 70;
    const preRaceNutrition = generatePreRaceNutrition(athWeight);
    const weatherEstimate = await fetchWeatherEstimate(raceForm.location, raceForm.date);

    const newRace: Race = {
      id: editingRaceId || crypto.randomUUID(),
      name: raceForm.name,
      date: raceForm.date,
      location: raceForm.location,
      distance: dist,
      elevation: elev,
      estimatedTotalTime: totalEstimatedTime,
      athleteId: targetAthleteId,
      targetCarbsPerHour: carbs,
      maxHeartRate: maxHR,
      restingHeartRate: restHR,
      gpxFileName: gpxFile ? gpxFile.name : null,
      weatherEstimate,
      preRaceNutrition,
      athleteMetrics: {
        weeklyKm: raceForm.weeklyKm,
        weeklyHours: raceForm.weeklyHours,
        weeklyDPlus: raceForm.weeklyDPlus,
        lthr: raceForm.lthr,
        flatPace: raceForm.flatPace,
        uphillPace: raceForm.uphillPace,
        downhillPace: raceForm.downhillPace
      },
      planSectors
    };

    const updatedRaces = localStorageService.saveRace(newRace);
    setRaces(updatedRaces);
    setEditingRaceId(null);
    setGpxFile(null);
    setGpxSummaryMsg(null);
    setActivityFiles([]);
    setFitSummaryMsg(null);
    setActiveTab('races-list');
  };

  const handleEditRace = (race: Race) => {
    setEditingRaceId(race.id);
    setGpxSummaryMsg(null);
    setFitSummaryMsg(null);
    setRaceForm({
      ...raceForm,
      name: race.name,
      date: race.date,
      location: race.location || 'Penacova',
      distance: String(race.distance),
      elevation: String(race.elevation),
      athleteId: race.athleteId || (athletes.length > 0 ? athletes[0].id : ''),
      targetCarbsPerHour: String(race.targetCarbsPerHour),
      maxHeartRate: String(race.maxHeartRate),
      restingHeartRate: String(race.restingHeartRate),
      weeklyKm: race.athleteMetrics?.weeklyKm || raceForm.weeklyKm,
      weeklyHours: race.athleteMetrics?.weeklyHours || raceForm.weeklyHours,
      weeklyDPlus: race.athleteMetrics?.weeklyDPlus || raceForm.weeklyDPlus,
      lthr: race.athleteMetrics?.lthr || raceForm.lthr,
      flatPace: race.athleteMetrics?.flatPace || raceForm.flatPace,
      uphillPace: race.athleteMetrics?.uphillPace || raceForm.uphillPace,
      downhillPace: race.athleteMetrics?.downhillPace || raceForm.downhillPace
    });
    setActiveTab('new-race');
  };

  const handleDeleteRace = (id: string) => {
    if (!confirm('Tem a certeza que deseja eliminar este plano de prova?')) return;
    const updated = localStorageService.deleteRace(id);
    setRaces(updated);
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
      document.body.innerHTML = `
        <div style="font-family: sans-serif; padding: 20px; color: black; background: white;">
          ${printContents}
        </div>
      `;
      window.print();
      document.body.innerHTML = originalContents;
      window.location.reload();
    }, 100);
  };

  const filteredRaces = filterAthleteId === 'all'
    ? races
    : races.filter((r) => r.athleteId === filterAthleteId);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans print:bg-white print:text-black">
      <nav className="border-b border-slate-800 bg-slate-900/90 backdrop-blur-md fixed top-0 w-full z-50 print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => setView('public')}>
            <div className="bg-emerald-500 p-2 rounded-xl">
              <Mountain className="h-5 w-5 text-slate-950" />
            </div>
            <span className="text-lg font-black tracking-wider bg-gradient-to-r from-emerald-400 to-teal-200 bg-clip-text text-transparent">
              TRAILX <span className="text-xs text-emerald-400 font-medium ml-1">COACH</span>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden md:flex items-center gap-1.5 text-[11px] bg-amber-500/10 text-amber-300 border border-amber-500/20 px-2.5 py-1 rounded-full">
              <HardDrive className="h-3 w-3" /> Modo Local Ativo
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
                onClick={enterLocalMode}
                className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-xl shadow-lg transition-all"
              >
                <LogIn className="h-4 w-4" /> Entrar no Painel
              </button>
            )}
          </div>
        </div>
      </nav>

      <main className="pt-24 pb-16 px-4 max-w-7xl mx-auto print:p-0">
        {view === 'public' && (
          <div className="space-y-12 py-12 text-center max-w-3xl mx-auto">
            <span className="px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-semibold rounded-full">
              Plataforma Exclusiva para Treinadores de Trail
            </span>
            <h1 className="text-4xl sm:text-6xl font-black tracking-tight text-white">
              Planos de Prova, Nutrição e Ritmos Cardíacos
            </h1>
            <p className="text-slate-400 text-base sm:text-lg">
              Faça a gestão dos seus atletas com análise de ficheiros .fit / .gz, estratégias de GPX e planos nutricionais.
            </p>
            <div className="flex flex-wrap justify-center gap-4 pt-4">
              <button
                onClick={enterLocalMode}
                className="px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl flex items-center gap-2 transition-all shadow-lg"
              >
                Entrar em Modo Local (Testar Agora) <HardDrive className="h-4 w-4" />
              </button>
              <button
                onClick={() => setView('login')}
                className="px-6 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold rounded-xl flex items-center gap-2 transition-all"
              >
                Ecrã de Login <LogIn className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {view === 'login' && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-800 p-6 sm:p-8 rounded-2xl max-w-md w-full shadow-2xl relative">
              <button onClick={() => setView('public')} className="absolute top-4 right-4 text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>

              <div className="text-center mb-6">
                <h2 className="text-2xl font-bold text-white">Login de Treinador</h2>
                <p className="text-xs text-amber-300 mt-1">Supabase em pausa — o acesso entra em Modo Local</p>
              </div>

              {errorMessage && (
                <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 text-red-400 text-xs rounded-xl">
                  {errorMessage}
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Email</label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-3 h-4 w-4 text-slate-500" />
                    <input
                      type="email"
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
                  Entrar em Modo Local
                </button>
              </form>
            </div>
          </div>
        )}

        {view === 'coach' && coachProfile && (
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
                  onClick={() => { setEditingRaceId(null); setGpxSummaryMsg(null); setFitSummaryMsg(null); setActiveTab('new-race'); }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-semibold transition-all ${
                    activeTab === 'new-race'
                      ? 'bg-emerald-500 text-slate-950 shadow-lg'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  <Sparkles className="h-4 w-4" /> Criar Nova Prova & GPX
                </button>
              </div>
            </div>

            <div className="md:col-span-3 space-y-6">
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
                                    {race.estimatedTotalTime && (
                                      <strong className="text-teal-300">Est.: {race.estimatedTotalTime} • </strong>
                                    )}
                                    <strong className="text-emerald-400">{race.targetCarbsPerHour}g HC/h</strong>
                                  </p>
                                </div>
                                <div className="flex items-center gap-2 print:hidden">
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
                                  <span className="text-xs text-emerald-400 font-semibold flex items-center gap-1 ml-2">
                                    {isExpanded ? 'Ocultar Detalhes' : 'Abrir Plano'}{' '}
                                    <ChevronDown className={`h-4 w-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                  </span>
                                </div>
                              </div>

                              {isExpanded && (
                                <div className="space-y-4 pt-4 border-t border-slate-800 animate-fadeIn">
                                  {race.weatherEstimate && (
                                    <div className="bg-slate-950 p-4 rounded-xl border border-blue-500/30 flex justify-between items-center text-xs">
                                      <div className="flex items-center gap-2">
                                        <CloudSun className="h-5 w-5 text-blue-400" />
                                        <span className="text-slate-300">
                                          Meteorologia Real: <strong>{race.weatherEstimate.condition}</strong> ({race.weatherEstimate.tempMin} / {race.weatherEstimate.tempMax})
                                        </span>
                                      </div>
                                    </div>
                                  )}

                                  {race.preRaceNutrition && (
                                    <div className="bg-slate-950 p-4 rounded-xl border border-emerald-500/30 space-y-2 text-xs">
                                      <strong className="text-emerald-400 flex items-center gap-1.5">
                                        <Apple className="h-4 w-4" /> Carbo-Loading (3 Dias Antes)
                                      </strong>
                                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-[11px] text-slate-300">
                                        <div className="bg-slate-900 p-2 rounded border border-slate-800"><strong>-3 Dias:</strong> {race.preRaceNutrition.dayMinus3}</div>
                                        <div className="bg-slate-900 p-2 rounded border border-slate-800"><strong>-2 Dias:</strong> {race.preRaceNutrition.dayMinus2}</div>
                                        <div className="bg-slate-900 p-2 rounded border border-slate-800"><strong>Véspera:</strong> {race.preRaceNutrition.dayMinus1}</div>
                                        <div className="bg-slate-900 p-2 rounded border border-slate-800"><strong>Manhã:</strong> {race.preRaceNutrition.raceMorning}</div>
                                      </div>
                                    </div>
                                  )}

                                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                    {race.planSectors.map((sec, idx) => (
                                      <div key={idx} className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs space-y-1">
                                        <strong className="text-emerald-400 block">{sec.sector}</strong>
                                        <span className="text-slate-300 block">{sec.distanceKm}</span>
                                        <span className="text-teal-300 block text-[11px]">
                                          Tempo setor: <strong>{sec.estimatedTimeFormatted}</strong> (Acum.: {sec.cumulativeTimeFormatted})
                                        </span>
                                        <p className="text-slate-400 text-[11px] pt-1"><strong>Terreno:</strong> {sec.terrain}</p>
                                        <p className="text-red-400 text-[11px]"><strong>FC:</strong> {sec.heartRateZone}</p>
                                        <p className="text-emerald-400 text-[11px]"><strong>Nutrição:</strong> {sec.carbsTarget}</p>
                                      </div>
                                    ))}
                                  </div>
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
                      <span className="text-xs uppercase tracking-widest text-emerald-400 font-bold">Gestão de Equipa (Local)</span>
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
                      Ainda não tem atletas registados. Use o menu para adicionar.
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
                      <span className="text-xs uppercase tracking-widest text-emerald-400 font-bold">Novo Registo (Local)</span>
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
                        placeholder="ex: Maria Costa"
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
                      Gravar Atleta Localmente
                    </button>
                  </form>
                </div>
              )}

              {activeTab === 'new-race' && (
                <div className="bg-slate-900 border border-slate-800 p-6 sm:p-8 rounded-2xl space-y-8 shadow-xl">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-4">
                    <div>
                      <span className="text-xs uppercase tracking-widest text-emerald-400 font-bold">Configuração & Meteorologia</span>
                      <h2 className="text-xl font-bold text-white">
                        {editingRaceId ? 'Editar Prova & Estratégia' : 'Criar Nova Prova, Meteorologia & Estratégia'}
                      </h2>
                    </div>
                    <button onClick={() => setActiveTab('races-list')} className="text-xs text-slate-400 hover:text-white">← Voltar</button>
                  </div>

                  <form onSubmit={handleSaveRace} className="space-y-8">
                    <div className="space-y-4">
                      <h3 className="text-sm font-bold text-emerald-400 uppercase tracking-wide flex items-center gap-2">
                        <Trophy className="h-4 w-4" /> 1. Detalhes da Prova, Localidade & Data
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
                          <label className="block text-xs text-slate-400 mb-1">Localidade da Prova (para Meteorologia)</label>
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
                            Carregue ficheiros para preencher automaticamente as métricas fisiológicas abaixo.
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
                          <Loader2 className="h-4 w-4 animate-spin" /> A analisar e a calcular médias reais...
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
                    </div>

                    <div className="space-y-6 pt-2">
                      <h3 className="text-sm font-bold text-emerald-400 uppercase tracking-wide flex items-center gap-2 border-t border-slate-800 pt-6">
                        <Activity className="h-4 w-4" /> 3. Perfil Fisiológico e Métricas do Atleta
                      </h3>

                      <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                        <span className="text-xs font-bold text-white uppercase tracking-wider block">Volume Médio Semanal</span>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Km / semana</label>
                            <input
                              type="text"
                              value={raceForm.weeklyKm}
                              onChange={(e) => setRaceForm({ ...raceForm, weeklyKm: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Horas / semana</label>
                            <input
                              type="text"
                              value={raceForm.weeklyHours}
                              onChange={(e) => setRaceForm({ ...raceForm, weeklyHours: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">D+ semanal (m)</label>
                            <input
                              type="text"
                              value={raceForm.weeklyDPlus}
                              onChange={(e) => setRaceForm({ ...raceForm, weeklyDPlus: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-4">
                        <span className="text-xs font-bold text-red-400 uppercase tracking-wider block flex items-center gap-1.5">
                          <Heart className="h-3.5 w-3.5" /> Frequência Cardíaca & Zonas
                        </span>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">FC Repouso (bpm)</label>
                            <input
                              type="number"
                              value={raceForm.restingHeartRate}
                              onChange={(e) => setRaceForm({ ...raceForm, restingHeartRate: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">FC Mínima (bpm)</label>
                            <input
                              type="number"
                              value={raceForm.minHeartRate}
                              onChange={(e) => setRaceForm({ ...raceForm, minHeartRate: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">FC Máxima (bpm)</label>
                            <input
                              type="number"
                              value={raceForm.maxHeartRate}
                              onChange={(e) => setRaceForm({ ...raceForm, maxHeartRate: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">FC Máx Testada</label>
                            <input
                              type="number"
                              value={raceForm.testedMaxHR}
                              onChange={(e) => setRaceForm({ ...raceForm, testedMaxHR: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-900">
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Limiar de FC (LTHR - bpm)</label>
                            <input
                              type="number"
                              value={raceForm.lthr}
                              onChange={(e) => setRaceForm({ ...raceForm, lthr: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-emerald-400 mb-1">Alvo Hidratos (g HC/h)</label>
                            <input
                              type="number"
                              value={raceForm.targetCarbsPerHour}
                              onChange={(e) => setRaceForm({ ...raceForm, targetCarbsPerHour: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-4">
                        <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider block">Ritmo & Velocidade</span>

                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Ritmo Médio</label>
                            <input
                              type="text"
                              value={raceForm.avgPace}
                              onChange={(e) => setRaceForm({ ...raceForm, avgPace: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Velocidade Média</label>
                            <input
                              type="text"
                              value={raceForm.avgSpeed}
                              onChange={(e) => setRaceForm({ ...raceForm, avgSpeed: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Ritmo em Plano</label>
                            <input
                              type="text"
                              value={raceForm.flatPace}
                              onChange={(e) => setRaceForm({ ...raceForm, flatPace: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Ritmo em Subida</label>
                            <input
                              type="text"
                              value={raceForm.uphillPace}
                              onChange={(e) => setRaceForm({ ...raceForm, uphillPace: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Ritmo em Descida</label>
                            <input
                              type="text"
                              value={raceForm.downhillPace}
                              onChange={(e) => setRaceForm({ ...raceForm, downhillPace: e.target.value })}
                              className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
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
                      {editingRaceId ? 'Guardar Alterações da Prova' : 'Gravar Plano Localmente'}
                    </button>
                  </form>
                </div>
              )}

              {activeTab === 'races-list' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-800 pb-4 print:hidden">
                    <div>
                      <span className="text-xs uppercase tracking-widest text-emerald-400 font-bold">Relatório & Histórico (Local)</span>
                      <h2 className="text-xl font-bold text-white">Planos de Prova Ativos ({filteredRaces.length})</h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <select
                        value={filterAthleteId}
                        onChange={(e) => setFilterAthleteId(e.target.value)}
                        className="bg-slate-900 border border-slate-800 text-slate-200 text-xs rounded-xl px-3 py-2 focus:outline-none focus:border-emerald-500"
                      >
                        <option value="all">Filtrar por Atleta: Todos</option>
                        {athletes.map((a) => (
                          <option key={a.id} value={a.id}>{a.full_name || a.name}</option>
                        ))}
                      </select>

                      <button
                        onClick={() => { setEditingRaceId(null); setGpxSummaryMsg(null); setFitSummaryMsg(null); setActiveTab('new-race'); }}
                        className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 transition-all"
                      >
                        <Sparkles className="h-3.5 w-3.5" /> Nova Prova
                      </button>
                    </div>
                  </div>

                  {filteredRaces.length === 0 ? (
                    <div className="bg-slate-900 border border-slate-800 p-12 rounded-2xl text-center text-slate-500 text-xs">
                      Nenhuma prova encontrada para o filtro selecionado. Clique em "Nova Prova" para testar.
                    </div>
                  ) : (
                    filteredRaces.map((race) => {
                      const assignedAthlete = athletes.find((a) => a.id === race.athleteId);
                      const isExpanded = expandedRaceIds[race.id];

                      return (
                        <div key={race.id} id={`race-card-${race.id}`} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 shadow-xl print:bg-white print:text-black print:border-none print:shadow-none">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4 print:border-slate-300">
                            <div className="cursor-pointer flex-1" onClick={() => toggleRaceExpand(race.id)}>
                              <div className="flex items-center gap-2">
                                <h3 className="text-2xl font-black text-white print:text-slate-900">{race.name}</h3>
                                <span className="text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full print:border-emerald-600 print:text-emerald-700">
                                  Atleta: {assignedAthlete?.full_name || assignedAthlete?.name || 'Geral'}
                                </span>
                              </div>
                              <p className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-4 print:text-slate-600">
                                <span><MapPin className="inline h-3 w-3 mr-1 text-emerald-400" />{race.location} ({race.date})</span>
                                <span><Mountain className="inline h-3 w-3 mr-1" />{race.distance} km • {race.elevation}m D+</span>
                                {race.estimatedTotalTime && (
                                  <span className="text-teal-300 font-medium"><Clock className="inline h-3 w-3 mr-1" />Tempo Est.: {race.estimatedTotalTime}</span>
                                )}
                                <span><Apple className="inline h-3 w-3 mr-1 text-emerald-400" />{race.targetCarbsPerHour}g HC/h</span>
                                <span><Heart className="inline h-3 w-3 mr-1 text-red-400" />FC Máx {race.maxHeartRate} bpm</span>
                              </p>
                            </div>

                            <div className="flex items-center gap-2 print:hidden">
                              <button
                                onClick={() => printSingleRace(race.id)}
                                className="px-3 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 rounded-lg text-xs flex items-center gap-1 transition-all shadow"
                              >
                                <Printer className="h-3.5 w-3.5" /> PDF do Plano
                              </button>
                              <button
                                onClick={() => toggleRaceExpand(race.id)}
                                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs flex items-center gap-1 transition-all"
                              >
                                {isExpanded ? 'Ocultar' : 'Abrir'} <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                              </button>
                              <button
                                onClick={() => handleEditRace(race)}
                                className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs flex items-center gap-1 transition-all"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteRace(race.id)}
                                className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg text-xs flex items-center gap-1 transition-all"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {(isExpanded || (typeof window !== 'undefined' && window.matchMedia('print').matches)) && (
                            <div className="space-y-6 animate-fadeIn">
                              {race.weatherEstimate && (
                                <div className="bg-slate-950 p-4 rounded-xl border border-blue-500/30 print:border-slate-300 print:bg-slate-50 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                                  <div className="flex items-center gap-2.5">
                                    <CloudSun className="h-6 w-6 text-blue-400" />
                                    <div>
                                      <span className="text-xs font-bold text-blue-400 uppercase tracking-wide block">Previsão Meteorológica Real em {race.location}</span>
                                      <span className="text-xs text-slate-300 print:text-slate-700">
                                        Condição: <strong>{race.weatherEstimate.condition}</strong> • Vento: {race.weatherEstimate.wind} • Humidade: {race.weatherEstimate.humidity}
                                      </span>
                                    </div>
                                  </div>
                                  <div className="text-xs bg-blue-500/10 text-blue-300 border border-blue-500/20 px-3 py-1.5 rounded-lg print:bg-white print:border-slate-300">
                                    Temperaturas: <strong>{race.weatherEstimate.tempMin} / {race.weatherEstimate.tempMax}</strong>
                                  </div>
                                </div>
                              )}

                              {race.athleteMetrics && (
                                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs print:bg-slate-50 print:border-slate-300">
                                  <div>
                                    <span className="text-slate-500 print:text-slate-600 block">Volume Semanal</span>
                                    <span className="text-white print:text-black font-medium">{race.athleteMetrics.weeklyKm} km | {race.athleteMetrics.weeklyHours}h</span>
                                  </div>
                                  <div>
                                    <span className="text-slate-500 print:text-slate-600 block">Limiar (LTHR)</span>
                                    <span className="text-red-400 font-medium">{race.athleteMetrics.lthr} bpm</span>
                                  </div>
                                  <div>
                                    <span className="text-slate-500 print:text-slate-600 block">Ritmo Plano</span>
                                    <span className="text-emerald-400 font-medium">{race.athleteMetrics.flatPace}</span>
                                  </div>
                                  <div>
                                    <span className="text-slate-500 print:text-slate-600 block">Ritmo Subida</span>
                                    <span className="text-emerald-400 font-medium">{race.athleteMetrics.uphillPace}</span>
                                  </div>
                                </div>
                              )}

                              {race.preRaceNutrition && (
                                <div className="bg-slate-950 p-5 rounded-xl border border-emerald-500/30 print:border-slate-300 print:bg-slate-50 space-y-3">
                                  <h4 className="text-xs font-bold text-emerald-400 uppercase tracking-wide flex items-center gap-2">
                                    <Apple className="h-4 w-4" /> Plano Nutricional de Pré-Prova (Carbo-Loading - 3 Dias Antes)
                                  </h4>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                                    <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 print:bg-white print:border-slate-300">
                                      <strong className="text-emerald-400 block mb-1">3 Dias Antes (-3)</strong>
                                      <span className="text-slate-300 print:text-slate-700">{race.preRaceNutrition.dayMinus3}</span>
                                    </div>
                                    <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 print:bg-white print:border-slate-300">
                                      <strong className="text-emerald-400 block mb-1">2 Dias Antes (-2)</strong>
                                      <span className="text-slate-300 print:text-slate-700">{race.preRaceNutrition.dayMinus2}</span>
                                    </div>
                                    <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 print:bg-white print:border-slate-300">
                                      <strong className="text-emerald-400 block mb-1">Véspera (-1)</strong>
                                      <span className="text-slate-300 print:text-slate-700">{race.preRaceNutrition.dayMinus1}</span>
                                    </div>
                                    <div className="bg-slate-900 p-3 rounded-lg border border-slate-800 print:bg-white print:border-slate-300">
                                      <strong className="text-emerald-400 block mb-1">Manhã da Prova</strong>
                                      <span className="text-slate-300 print:text-slate-700">{race.preRaceNutrition.raceMorning}</span>
                                    </div>
                                  </div>
                                </div>
                              )}

                              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                {race.planSectors.map((sec, idx) => (
                                  <div key={idx} className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3 print:bg-slate-50 print:border-slate-300">
                                    <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider block">
                                      {sec.sector}
                                    </span>
                                    <div className="text-xs text-slate-300 print:text-slate-800 font-medium">{sec.distanceKm}</div>
                                    {sec.estimatedTimeFormatted && (
                                      <div className="text-[11px] text-teal-300 font-semibold">
                                        Duração troço: {sec.estimatedTimeFormatted} • Passagem: {sec.cumulativeTimeFormatted}
                                      </div>
                                    )}

                                    <div className="space-y-2 pt-2 border-t border-slate-900 print:border-slate-200 text-xs">
                                      <div>
                                        <span className="text-slate-500 print:text-slate-600 block">Terreno & Pacing</span>
                                        <span className="text-slate-200 print:text-slate-900">{sec.terrain}</span>
                                      </div>
                                      <div>
                                        <span className="text-slate-500 print:text-slate-600 block">Ritmo Cardíaco Recomendado</span>
                                        <span className="text-red-400 font-medium">{sec.heartRateZone}</span>
                                      </div>
                                      <div>
                                        <span className="text-slate-500 print:text-slate-600 block">Estratégia Nutricional (HC/h)</span>
                                        <span className="text-emerald-400 font-medium">{sec.carbsTarget} ({sec.hydration})</span>
                                      </div>
                                      <div className="bg-slate-900/80 p-2.5 rounded-lg border border-slate-800 print:bg-white print:border-slate-200 text-[11px] text-slate-400 print:text-slate-700 mt-2">
                                        <Apple className="h-3 w-3 text-emerald-400 inline mr-1" />
                                        {sec.nutritionTips}
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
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
