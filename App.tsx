import React, { useEffect, useRef, useState } from 'react';

import {

  SafeAreaView,

  ScrollView,

  StyleSheet,

  Text,

  TextInput,

  TouchableOpacity,

  View,

  Alert,
  Modal,
  Share,
  Platform,
  Linking,

} from 'react-native';

import { StatusBar } from 'expo-status-bar';

import AsyncStorage from '@react-native-async-storage/async-storage';
import ConfettiCannon from 'react-native-confetti-cannon';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';
import * as XLSX from 'xlsx';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';



type Weapon = { id: string; name: string; type?: 'Pistol' | 'Revolver'; brand?: string; caliber?: string; isClubWeapon?: boolean; };
type Competition = { id: string; date: string; discipline: string; classType: 'Fin' | 'Grov' | ''; weaponId: string; weaponName: string; result: string; };



type SessionStatus = 'completed' | 'aborted' | 'no-score';

type Session = {

  id: string;

  date: string;

  startTime: string;

  endTime: string;

  duration: number;

  weaponId: string;

  weaponName: string;

  discipline: string;

  series: number[];

  shotValues?: number[];

  total: number;

  shots: number;

  pauses: number;
  status?: SessionStatus;
  note?: string;

};



type MaintenanceEntry = {
  id: string; weaponId: string; weaponName: string; date: string;
  totalShotsAtService: number; tasks: string[]; note: string;
};

type Screen = 'home' | 'new' | 'history' | 'nonScoringHistory' | 'weapons' | 'maintenance' | 'weaponMaintenance' | 'settings' | 'profile' | 'about' | 'competitions';
type UserProfile = { name: string; club: string };



const SESSION_KEY = '@skytterboka_sessions';
const NON_SCORING_SESSION_KEY = '@skytterboka_non_scoring_sessions';

const WEAPON_KEY = '@skytterboka_weapons';
const DRAFT_KEY = '@skytterboka_active_draft';
const MAINTENANCE_KEY = '@skytterboka_maintenance';
const PROFILE_KEY = '@skytterboka_profile';
const COMPETITION_KEY = '@skytterboka_competitions';
const MANUAL_SHOTS_KEY = '@skytterboka_manual_shots';



const DISCIPLINE = '10 meter luftpistol';
const PLINKING = '25 m plinking';
const CALIBERS = ['Luft', '.22', '.25 ACP', '.32 ACP', '.32 S&W', '.38 ACP', '.38 S&W', '9mm', '.357 Magnum', '.40 S&W', '.44 Magnum', '.45 ACP', '.45 Colt', '.454 Casull', '.500 S&W'];



function formatTime(seconds: number) {

  const h = Math.floor(seconds / 3600);

  const m = Math.floor((seconds % 3600) / 60);

  const s = seconds % 60;



  return [h, m, s]

    .map((v) => String(v).padStart(2, '0'))

    .join(':');

}



function formatDate(date: string) {

  return new Date(date).toLocaleDateString('nb-NO', {

    day: '2-digit',

    month: '2-digit',

    year: 'numeric',

  });

}

// Felles meldingsfunksjon: React Native Alert fungerer ikke likt i nettleser.
function showMessage(title: string, message: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}

function showConfirm(title: string, message: string, onConfirm: () => void | Promise<void>, confirmText = 'Bekreft') {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    if (window.confirm(`${title}\n\n${message}`)) void onConfirm();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Avbryt', style: 'cancel' },
    { text: confirmText, style: 'destructive', onPress: () => { void onConfirm(); } },
  ]);
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [profile, setProfile] = useState<UserProfile>({ name: '', club: '' });
  const [profileNameInput, setProfileNameInput] = useState('');
  const [profileClubInput, setProfileClubInput] = useState('');
  const [editingProfile, setEditingProfile] = useState(false);

  const [sessions, setSessions] = useState<Session[]>([]);

  const [weapons, setWeapons] = useState<Weapon[]>([]);
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [manualShotCounts, setManualShotCounts] = useState<{ id: string; weaponId: string; shots: number; date: string }[]>([]);
  const [newWeaponIsClub, setNewWeaponIsClub] = useState(false);
  const [shotsModalVisible, setShotsModalVisible] = useState(false);
  const [shotsWeaponId, setShotsWeaponId] = useState('');
  const [shotsInput, setShotsInput] = useState('');
  const [quickModalVisible, setQuickModalVisible] = useState(false);
  const [quickShotsInput, setQuickShotsInput] = useState('');
  const [quickWeaponId, setQuickWeaponId] = useState('');
  const [quickNeedsWeapon, setQuickNeedsWeapon] = useState(false);
  const [competitionDate, setCompetitionDate] = useState(new Date().toISOString().slice(0,10));
  const [competitionDiscipline, setCompetitionDiscipline] = useState('Hurtig');
  const [competitionClass, setCompetitionClass] = useState<'Fin' | 'Grov' | ''>('Fin');
  const [competitionWeaponId, setCompetitionWeaponId] = useState('');
  const [competitionResult, setCompetitionResult] = useState('');
  const [installPromptEvent, setInstallPromptEvent] = useState<any>(null);
  const [maintenanceEntries, setMaintenanceEntries] = useState<MaintenanceEntry[]>([]);
  const [maintenanceWeaponId, setMaintenanceWeaponId] = useState('');
  const [maintenanceModalVisible, setMaintenanceModalVisible] = useState(false);
  const [maintenanceTasks, setMaintenanceTasks] = useState<string[]>(Array(5).fill(''));
  const [maintenanceNote, setMaintenanceNote] = useState('');

  const [selectedWeapon, setSelectedWeapon] = useState('');

  const [newWeapon, setNewWeapon] = useState('');
  const [newWeaponType, setNewWeaponType] = useState<'Pistol' | 'Revolver'>('Pistol');
  const [newWeaponBrand, setNewWeaponBrand] = useState('');
  const [newWeaponCaliber, setNewWeaponCaliber] = useState('Luft');
  const [discipline, setDiscipline] = useState(DISCIPLINE);
  const [shotValues, setShotValues] = useState<string[]>([]);
  const [sessionNote, setSessionNote] = useState('');
  const [noScoreMode, setNoScoreMode] = useState(false);
  const [selectedHistoryDiscipline, setSelectedHistoryDiscipline] = useState(DISCIPLINE);



  const [series, setSeries] = useState([

    '', '', '', '', '', '',

  ]);



  const [started, setStarted] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [startTimestamp, setStartTimestamp] = useState<number | null>(null);
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
  const [activeElapsed, setActiveElapsed] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [pauseCount, setPauseCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [recordCelebrationVisible, setRecordCelebrationVisible] = useState(false);
  const [recordCelebrationScore, setRecordCelebrationScore] = useState(0);



  // PWA: koble manifest og service worker kun i nettleseren.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

    const manifest = document.createElement('link');
    manifest.rel = 'manifest';
    manifest.href = './manifest.json';
    document.head.appendChild(manifest);

    const theme = document.createElement('meta');
    theme.name = 'theme-color';
    theme.content = '#15191F';
    document.head.appendChild(theme);

    const captureInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPromptEvent(event);
    };
    window.addEventListener('beforeinstallprompt', captureInstallPrompt as EventListener);

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register(new URL('./sw.js', window.location.href).toString())
          .catch((error) => console.warn('Skytterboka: service worker kunne ikke registreres.', error));
      }, { once: true });
    }

    return () => {
      manifest.remove();
      theme.remove();
      window.removeEventListener('beforeinstallprompt', captureInstallPrompt as EventListener);
    };
  }, []);

  // Hent lagrede data

  useEffect(() => {

    async function loadData() {

      try {

        const savedSessions = await AsyncStorage.getItem(SESSION_KEY);
        const savedNonScoringSessions = await AsyncStorage.getItem(NON_SCORING_SESSION_KEY);

        const savedWeapons = await AsyncStorage.getItem(WEAPON_KEY);
        const savedMaintenance = await AsyncStorage.getItem(MAINTENANCE_KEY);
        const savedDraft = await AsyncStorage.getItem(DRAFT_KEY);
        const savedProfile = await AsyncStorage.getItem(PROFILE_KEY);
        const savedCompetitions = await AsyncStorage.getItem(COMPETITION_KEY);
        const savedManualShots = await AsyncStorage.getItem(MANUAL_SHOTS_KEY);
        if (savedCompetitions) setCompetitions(JSON.parse(savedCompetitions));
        if (savedManualShots) setManualShotCounts(JSON.parse(savedManualShots));
        if (savedProfile) {
          const parsedProfile: UserProfile = JSON.parse(savedProfile);
          setProfile(parsedProfile);
          setProfileNameInput(parsedProfile.name ?? '');
          setProfileClubInput(parsedProfile.club ?? '');
        } else {
          setScreen('profile');
        }



        if (savedDraft) {
          const draft = JSON.parse(savedDraft);
          setStarted(Boolean(draft.started));
          setIsRunning(Boolean(draft.isRunning));
          setStartTimestamp(draft.startTimestamp ?? null);
          setRunStartedAt(draft.runStartedAt ?? null);
          setActiveElapsed(draft.activeElapsed ?? 0);
          setElapsed(
            (draft.activeElapsed ?? 0) +
            (draft.isRunning && draft.runStartedAt
              ? Math.floor((Date.now() - draft.runStartedAt) / 1000)
              : 0)
          );
          setPauseCount(draft.pauseCount ?? 0);
          setSeries(draft.series ?? ['', '', '', '', '', '']);
          setDiscipline(draft.discipline ?? DISCIPLINE);
          setShotValues(draft.shotValues ?? Array(5).fill(''));
          setSessionNote(draft.sessionNote ?? '');
          setNoScoreMode(Boolean(draft.noScoreMode));
          setSelectedWeapon(draft.selectedWeapon ?? '');
          if (savedProfile) setScreen(draft.started ? 'new' : 'home');
        }

        // Separate scored sessions from non-scoring/aborted sessions in persistent storage.
        // Migrate older installs that stored every session in the original SESSION_KEY.
        const legacySessions: Session[] = savedSessions ? JSON.parse(savedSessions) : [];
        let nonScoringSessions: Session[] = savedNonScoringSessions ? JSON.parse(savedNonScoringSessions) : [];
        if (!savedNonScoringSessions && legacySessions.some((item) => item.status === 'no-score' || item.status === 'aborted')) {
          nonScoringSessions = legacySessions.filter((item) => item.status === 'no-score' || item.status === 'aborted');
          const onlyScored = legacySessions.filter((item) => item.status !== 'no-score' && item.status !== 'aborted');
          await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(onlyScored));
          await AsyncStorage.setItem(NON_SCORING_SESSION_KEY, JSON.stringify(nonScoringSessions));
        }
        setSessions([...legacySessions.filter((item) => item.status !== 'no-score' && item.status !== 'aborted'), ...nonScoringSessions]);

        if (savedMaintenance) setMaintenanceEntries(JSON.parse(savedMaintenance));



        if (savedWeapons) {

          setWeapons(JSON.parse(savedWeapons));

        } else {

          const defaultWeapons = [
            { id: 'club-1', name: 'Klubbvåpen', isClubWeapon: true },
          ];

          setWeapons(defaultWeapons);

          await AsyncStorage.setItem(

            WEAPON_KEY,

            JSON.stringify(defaultWeapons)

          );

          setSelectedWeapon('club-1');

        }

      } catch (error) {

        showMessage('Feil', 'Kunne ikke hente lagrede data.');

      } finally {

        setLoading(false);

      }

    }



    loadData();

  }, []);



  // Velg første våpen automatisk

  useEffect(() => {

    if (!selectedWeapon && weapons.length > 0) {

      setSelectedWeapon(weapons[0].id);

    }

  }, [weapons, selectedWeapon]);



  // Stoppeklokke: beregn fra tidsstempler, ikke fra antall intervall-tikk.
  // Dermed viser klokken riktig tid også etter skjermlås eller bakgrunnsmodus.
  useEffect(() => {
    if (!isRunning || !runStartedAt) return;

    const updateClock = () => {
      setElapsed(activeElapsed + Math.floor((Date.now() - runStartedAt) / 1000));
    };

    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, [isRunning, runStartedAt, activeElapsed]);

  // Lagre kladd fortløpende. Ved gjenåpning beregnes pågående tidsintervall på nytt.
  useEffect(() => {
    if (loading) return;

    async function persistDraft() {
      if (!started || !startTimestamp) {
        await AsyncStorage.removeItem(DRAFT_KEY);
        return;
      }

      await AsyncStorage.setItem(DRAFT_KEY, JSON.stringify({
        started,
        isRunning,
        startTimestamp,
        runStartedAt,
        activeElapsed,
        pauseCount,
        series,
        shotValues,
        discipline,
        selectedWeapon, sessionNote, noScoreMode,
      }));
    }

    persistDraft().catch(() => {});
  }, [loading, started, isRunning, startTimestamp, runStartedAt, activeElapsed, pauseCount, series, shotValues, discipline, selectedWeapon, sessionNote, noScoreMode]);



  const currentWeapon = weapons.find(

    (weapon) => weapon.id === selectedWeapon

  );



  const parsedShots = shotValues.map((value) => value.trim() === '' ? null : Number(value));
  const plinkingSeries = Array.from({ length: Math.max(1, Math.ceil(shotValues.length / 5)) }, (_, i) => parsedShots.slice(i * 5, i * 5 + 5));
  const plinkingTotals: number[] = plinkingSeries.map((group) => group.reduce<number>((sum, value) => sum + (value ?? 0), 0));
  const enteredShots = parsedShots.filter((value): value is number => value !== null);
  const plinkingValid = parsedShots.every((value) => value === null || (Number.isInteger(value) && value >= 0 && value <= 10));
  const parsedSeries = series.map((value) =>

    value.trim() === '' ? null : Number(value.replace(',', '.'))

  );



  const validSeries = parsedSeries.every(

    (value) =>

      value !== null &&

      Number.isFinite(value) &&

      value >= 0 &&

      value <= 100

  );



  const total: number = discipline === PLINKING
    ? plinkingTotals.reduce<number>((sum, value) => sum + value, 0)
    : parsedSeries.reduce<number>((sum, value) => sum + (value ?? 0), 0);



  const completedSeries = parsedSeries.filter(

    (value) => value !== null

  ).length;



  const allSeriesEntered = discipline === PLINKING ? plinkingValid && enteredShots.length > 0 : validSeries && completedSeries === 6;



  async function saveProfile() {
    const nextProfile = { name: profileNameInput.trim(), club: profileClubInput.trim() };
    if (!nextProfile.name || !nextProfile.club) {
      showMessage('Fyll ut feltene', 'Skriv inn både navn og skyteklubb.');
      return;
    }
    try {
      await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(nextProfile));
      setProfile(nextProfile);
      setEditingProfile(false);
      setScreen('home');
      showMessage('Profil lagret', 'Profilen din er lagret på denne enheten.');
    } catch {
      showMessage('Feil', 'Kunne ikke lagre profilen.');
    }
  }

  function renderProfile() {
    return (
      <>
        <Text style={styles.logo}>SKYTTERBOKA</Text>
        <Text style={styles.pageTitle}>{editingProfile ? 'Rediger profil' : 'Velkommen!'}</Text>
        <Text style={styles.muted}>Legg inn navn og skyteklubb. Opplysningene lagres lokalt på denne enheten og brukes i Excel-eksporten.</Text>
        <View style={styles.card}>
          <Text style={styles.label}>NAVN</Text>
          <TextInput style={styles.textInput} value={profileNameInput} onChangeText={setProfileNameInput} placeholder="Ditt navn" placeholderTextColor="#687381" autoCapitalize="words" />
          <Text style={[styles.label, { marginTop: 18 }]}>SKYTEKLUBB</Text>
          <TextInput style={styles.textInput} value={profileClubInput} onChangeText={setProfileClubInput} placeholder="Navn på skyteklubb" placeholderTextColor="#687381" autoCapitalize="words" />
          <TouchableOpacity style={styles.newButton} onPress={saveProfile}>
            <Text style={styles.newButtonText}>LAGRE PROFIL</Text>
          </TouchableOpacity>
          {editingProfile && <TouchableOpacity style={styles.cancelButton} onPress={() => { setEditingProfile(false); setProfileNameInput(profile.name); setProfileClubInput(profile.club); setScreen('settings'); }}><Text style={styles.cancelButtonText}>Avbryt</Text></TouchableOpacity>}
        </View>
      </>
    );
  }

  async function saveSessions(updated: Session[]) {
    const scoredSessions = updated.filter((item) => item.status !== 'no-score' && item.status !== 'aborted');
    const nonScoringSessions = updated.filter((item) => item.status === 'no-score' || item.status === 'aborted');
    await AsyncStorage.multiSet([
      [SESSION_KEY, JSON.stringify(scoredSessions)],
      [NON_SCORING_SESSION_KEY, JSON.stringify(nonScoringSessions)],
    ]);
    setSessions(updated);
  }

  function deleteSession(session: Session) {
    const remove = async () => {
      try {
        await saveSessions(sessions.filter((item) => item.id !== session.id));
        showMessage('Økt slettet', 'Treningsøkten er fjernet fra historikken.');
      } catch (error) {
        showMessage('Feil', 'Kunne ikke slette økten. Prøv igjen.');
      }
    };

    showConfirm('Slett økt?', 'Denne treningsøkten slettes permanent.', remove, 'Slett');
  }



  async function saveWeapons(updated: Weapon[]) {
    await AsyncStorage.setItem(WEAPON_KEY, JSON.stringify(updated));
    setWeapons(updated);
  }

  function removeWeapon(weapon: Weapon) {
    const remove = async () => {
      const updated = weapons.filter((item) => item.id !== weapon.id);
      await saveWeapons(updated);
      if (selectedWeapon === weapon.id) setSelectedWeapon('');
    };

    showConfirm('Fjern våpen?', `Våpenet ${weapon.name} fjernes fra listen, men beholdes i tidligere treningshistorikk.`, remove, 'Fjern');
  }

  async function saveMaintenanceEntries(updated: MaintenanceEntry[]) {
    await AsyncStorage.setItem(MAINTENANCE_KEY, JSON.stringify(updated));
    setMaintenanceEntries(updated);
  }

  function totalForWeapon(weaponId: string) {
    const sessionShots = sessions.filter((session) => session.weaponId === weaponId)
      .reduce((sum, session) => sum + (Number(session.shots) || 0), 0);
    const manuallyAdded = manualShotCounts.filter((entry) => entry.weaponId === weaponId)
      .reduce((sum, entry) => sum + (Number(entry.shots) || 0), 0);
    return sessionShots + manuallyAdded;
  }

  function shotsSinceMaintenance(weaponId: string) {
    const latest = maintenanceEntries.filter((entry) => entry.weaponId === weaponId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
    return Math.max(0, totalForWeapon(weaponId) - (latest?.totalShotsAtService ?? 0));
  }

  function openMaintenanceForm(weaponId: string) {
    setMaintenanceWeaponId(weaponId); setMaintenanceTasks([]); setMaintenanceNote('');
    setMaintenanceModalVisible(true);
  }

  function toggleMaintenanceTask(task: string) {
    setMaintenanceTasks((current) => current.includes(task) ? current.filter((x) => x !== task) : [...current, task]);
  }

  async function registerMaintenance() {
    const weapon = weapons.find((item) => item.id === maintenanceWeaponId);
    if (!weapon) return;
    if (!maintenanceTasks.length) { showMessage('Velg vedlikehold', 'Kryss av for puss, smøring eller annet.'); return; }
    if (maintenanceTasks.includes('Annet') && !maintenanceNote.trim()) { showMessage('Legg til notat', 'Beskriv hva som ble gjort under «Annet».'); return; }
    const entry: MaintenanceEntry = {
      id: Date.now().toString(), weaponId: weapon.id, weaponName: weapon.name,
      date: new Date().toISOString(), totalShotsAtService: totalForWeapon(weapon.id),
      tasks: maintenanceTasks, note: maintenanceTasks.includes('Annet') ? maintenanceNote.trim() : '',
    };
    try {
      await saveMaintenanceEntries([entry, ...maintenanceEntries]);
      setMaintenanceModalVisible(false); setMaintenanceTasks([]); setMaintenanceNote('');
      showMessage('Vedlikehold lagret', `Skuddstand: ${entry.totalShotsAtService}. Telleren siden siste vedlikehold er nå nullstilt.`);
    } catch (error) { showMessage('Feil', 'Kunne ikke lagre vedlikeholdet.'); }
  }




  function openNewSession() {
    if (started) { setScreen('new'); return; }

    if (weapons.length === 0) {

      showMessage('Ingen våpen', 'Registrer et våpen først.');

      return;

    }



    setSeries(['', '', '', '', '', '']);
    setShotValues(Array(5).fill(''));
    setDiscipline(DISCIPLINE);
    setSessionNote('');
    setNoScoreMode(false);

    setStarted(false);

    setStartTimestamp(null);

    setElapsed(0);

    setSelectedWeapon(weapons[0].id);

    setScreen('new');

  }



  function startTimer() {
    if (!noScoreMode && !selectedWeapon) {
      showMessage('Velg våpen', 'Du må velge et våpen først.');
      return;
    }

    const now = Date.now();
    if (!started) {
      setStarted(true);
      setStartTimestamp(now);
      setActiveElapsed(0);
      setElapsed(0);
      setPauseCount(0);
    }
    setRunStartedAt(now);
    setIsRunning(true);
  }

  function pauseTimer() {
    if (!isRunning || !runStartedAt) return;
    const now = Date.now();
    const updatedElapsed = activeElapsed + Math.floor((now - runStartedAt) / 1000);
    setActiveElapsed(updatedElapsed);
    setElapsed(updatedElapsed);
    setRunStartedAt(null);
    setIsRunning(false);
    setPauseCount((count) => count + 1);
  }



  function updateSeries(index: number, value: string) {

    const cleaned = value.replace(',', '.');



    if (cleaned !== '' && !/^\d{0,3}(\.\d?)?$/.test(cleaned)) {

      return;

    }



    const updated = [...series];

    updated[index] = cleaned;

    setSeries(updated);

  }



  function updateShot(index: number, value: string) {
    if (value !== '' && !/^\d{1,2}$/.test(value)) return;
    if (value !== '' && Number(value) > 10) return;
    setShotValues((current) => { const next = [...current]; while (next.length <= index) next.push(''); next[index] = value; const lastRowStart = Math.floor((index) / 5) * 5; const rowFilled = next.slice(lastRowStart, lastRowStart + 5).length === 5 && next.slice(lastRowStart, lastRowStart + 5).every((v) => v !== ''); if (rowFilled && next.length === lastRowStart + 5) next.push('', '', '', '', ''); return next; });
  }

  async function abortSession() {
    if (!started || !startTimestamp) return;

    const confirmAbort = async () => {
      try {
        const now = new Date();
        const duration = activeElapsed + (isRunning && runStartedAt
          ? Math.floor((now.getTime() - runStartedAt) / 1000)
          : 0);
        const weapon = weapons.find((w) => w.id === selectedWeapon);
        const item: Session = {
          id: Date.now().toString(),
          date: now.toISOString(),
          startTime: new Date(startTimestamp).toISOString(),
          endTime: now.toISOString(),
          duration,
          weaponId: weapon?.id ?? '',
          weaponName: weapon?.name ?? 'Ikke valgt',
          discipline,
          series: discipline === PLINKING ? plinkingTotals : parsedSeries.map((v) => v ?? 0),
          shotValues: discipline === PLINKING ? enteredShots : undefined,
          total,
          shots: discipline === PLINKING ? enteredShots.length : completedSeries * 10,
          pauses: pauseCount,
          status: 'aborted',
          note: sessionNote.trim(),
        };

        await saveSessions([item, ...sessions]);
        setStarted(false);
        setIsRunning(false);
        setStartTimestamp(null);
        setRunStartedAt(null);
        setActiveElapsed(0);
        setElapsed(0);
        setPauseCount(0);
        setShotValues(Array(5).fill(''));
        setSessionNote('');
        await AsyncStorage.removeItem(DRAFT_KEY);
        setScreen('nonScoringHistory');
      } catch (error) {
        showMessage('Feil', 'Kunne ikke lagre den avbrutte økten.');
      }
    };

    showConfirm(
      'Avslutte økten som avbrutt?',
      'Økten lagres i historikken med registrerte treff og tidsbruk.',
      confirmAbort,
      'Avslutt'
    );
  }

  async function finishSession() {

    if (!started || !startTimestamp) {

      showMessage('Start først', 'Start klokken før du avslutter økten.');

      return;

    }



    if (!noScoreMode && !allSeriesEntered) {
      showMessage('Manglende resultater', discipline === PLINKING ? 'Registrer minst ett gyldig treff.' : 'Registrer alle seks seriene før du avslutter.');
      return;
    }



    const weapon = weapons.find((item) => item.id === selectedWeapon);
    if (!weapon && !noScoreMode) return;



    const now = new Date();
    const finalDuration = activeElapsed +
      (isRunning && runStartedAt
        ? Math.floor((now.getTime() - runStartedAt) / 1000)
        : 0);

    const newSession: Session = {

      id: Date.now().toString(),

      date: now.toISOString(),

      startTime: new Date(startTimestamp).toISOString(),

      endTime: now.toISOString(),

      duration: finalDuration,

      weaponId: weapon?.id ?? '',

      weaponName: weapon?.name ?? 'Ikke valgt',

      discipline,
      series: noScoreMode ? [] : discipline === PLINKING ? plinkingTotals.filter((_, i) => i * 5 < shotValues.length) : parsedSeries.map((value) => value ?? 0),
      shotValues: !noScoreMode && discipline === PLINKING ? enteredShots : undefined,
      total: noScoreMode ? 0 : discipline === PLINKING ? total : Number(total.toFixed(1)),
      shots: noScoreMode ? 0 : discipline === PLINKING ? enteredShots.length : 60,
      status: noScoreMode ? 'no-score' : 'completed', note: sessionNote.trim(),
      pauses: pauseCount,
    };



    try {

      const previousBest = sessions
        .filter((session) => session.discipline === newSession.discipline && (session.status ?? 'completed') === 'completed')
        .reduce((best, session) => Math.max(best, session.total), 0);
      const isNewPersonalRecord = !noScoreMode && newSession.total > previousBest;

      await saveSessions([newSession, ...sessions]);



      setStarted(false);
      setIsRunning(false);
      setStartTimestamp(null);
      setRunStartedAt(null);
      setActiveElapsed(0);
      setElapsed(0);
      setPauseCount(0);
      setShotValues(Array(5).fill(''));
      setDiscipline(DISCIPLINE);
      setNoScoreMode(false); setSessionNote('');
      await AsyncStorage.removeItem(DRAFT_KEY);
      setScreen('home');



      if (isNewPersonalRecord) {
        setRecordCelebrationScore(newSession.total);
        setRecordCelebrationVisible(true);
      } else {
        showMessage('Økt lagret!', noScoreMode ? `Trening uten poengregistrering\n${formatTime(newSession.duration)}` : `${newSession.total} poeng\n${newSession.shots} skudd\n${formatTime(newSession.duration)}`);
      }

    } catch (error) {

      showMessage('Feil', 'Kunne ikke lagre økten.');

    }

  }



  async function registerManualShots() {
    const shots = Number(shotsInput);
    if (!shotsWeaponId || !Number.isInteger(shots) || shots <= 0) {
      showMessage('Ugyldig registrering', 'Velg våpen og skriv inn et positivt helt antall skudd.');
      return;
    }
    const entry = { id: Date.now().toString(), weaponId: shotsWeaponId, shots, date: new Date().toISOString() };
    try {
      const updated = [entry, ...manualShotCounts];
      await AsyncStorage.setItem(MANUAL_SHOTS_KEY, JSON.stringify(updated));
      setManualShotCounts(updated);
      setShotsModalVisible(false);
      setShotsInput('');
      showMessage('Skudd registrert', `${shots} skudd er lagt til våpenets total.`);
    } catch {
      showMessage('Feil', 'Kunne ikke lagre skuddregistreringen.');
    }
  }

  async function saveQuickRegistration(withShots: boolean) {
    const shots = withShots ? Number(quickShotsInput) : 0;
    if (withShots && (!Number.isInteger(shots) || shots <= 0)) {
      showMessage('Ugyldig antall', 'Skriv inn et positivt helt antall skudd.');
      return;
    }
    const weapon = withShots ? weapons.find((item) => item.id === quickWeaponId) : undefined;
    if (withShots && !weapon) {
      showMessage('Velg våpen', 'Velg hvilket våpen skuddene skal registreres på.');
      return;
    }
    const now = new Date();
    const item: Session = {
      id: `quick-${Date.now()}`,
      date: now.toISOString(),
      startTime: now.toISOString(),
      endTime: now.toISOString(),
      duration: 0,
      weaponId: weapon?.id ?? '',
      weaponName: weapon?.name ?? 'Ikke valgt',
      discipline: 'Hurtigregistrering',
      series: [],
      total: 0,
      shots: shots,
      pauses: 0,
      status: 'no-score',
      note: '',
    };
    try {
      await saveSessions([item, ...sessions]);
      setQuickModalVisible(false);
      setQuickNeedsWeapon(false);
      setQuickShotsInput('');
      setQuickWeaponId('');
      showMessage('Trening registrert', withShots ? `Dagens trening er lagret med ${shots} skudd på ${weapon?.name}.` : 'Dagens treningsdag er lagret uten skuddregistrering.');
    } catch {
      showMessage('Feil', 'Kunne ikke lagre hurtigregistreringen.');
    }
  }

  async function saveCompetition() {
    const dateValue = new Date(`${competitionDate}T12:00:00`);
    if (!competitionDate || Number.isNaN(dateValue.getTime())) {
      showMessage('Ugyldig dato', 'Skriv dato på formatet ÅÅÅÅ-MM-DD.');
      return;
    }
    if (!competitionResult.trim()) {
      showMessage('Mangler resultat', 'Legg inn resultatet fra stevnet.');
      return;
    }
    const weapon = weapons.find((item) => item.id === competitionWeaponId);
    if (!weapon) {
      showMessage('Velg våpen', 'Velg våpenet du brukte i stevnet.');
      return;
    }
    const item: Competition = {
      id: Date.now().toString(),
      date: dateValue.toISOString(),
      discipline: competitionDiscipline,
      classType: competitionDiscipline === '10m luft' ? '' : competitionClass,
      weaponId: weapon.id,
      weaponName: weapon.name,
      result: competitionResult.trim(),
    };
    try {
      const updated = [item, ...competitions].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      await AsyncStorage.setItem(COMPETITION_KEY, JSON.stringify(updated));
      setCompetitions(updated);
      setCompetitionResult('');
      setCompetitionDate(new Date().toISOString().slice(0, 10));
      showMessage('Stevne lagret', 'Resultatet er lagt til i stevneoversikten.');
    } catch {
      showMessage('Feil', 'Kunne ikke lagre stevneresultatet.');
    }
  }

  async function exportCompetitionsPdf() {
    const escapeHtml = (value: unknown) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const disciplines = ['Hurtig', 'Standard', 'VM', 'NAIS', '10m luft'];
    const sections = disciplines.map((name) => {
      const items = competitions.filter((item) => item.discipline === name).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      if (!items.length) return '';
      const rows = items.map((item) => `<tr><td>${escapeHtml(formatDate(item.date))}</td><td>${escapeHtml(item.classType || '–')}</td><td>${escapeHtml(item.weaponName)}</td><td>${escapeHtml(item.result)}</td></tr>`).join('');
      return `<h2>${escapeHtml(name)}</h2><table><thead><tr><th>Dato</th><th>Klasse</th><th>Våpen</th><th>Resultat</th></tr></thead><tbody>${rows}</tbody></table>`;
    }).join('');
    const html = `<!DOCTYPE html><html lang="no"><head><meta charset="utf-8"><style>@page{size:A4 landscape;margin:16mm}body{font-family:Arial;color:#202833;font-size:11px}header{border-bottom:3px solid #f59e0b;padding-bottom:12px}.brand{font-size:23px;font-weight:800;color:#d97706}h1{font-size:16px}h2{margin-top:22px;color:#b45309;text-transform:uppercase;font-size:13px}table{width:100%;border-collapse:collapse;margin-bottom:16px}th{background:#27313d;color:white;text-align:left;padding:8px}td{padding:7px;border-bottom:1px solid #d9dee5}footer{margin-top:22px;border-top:1px solid #d9dee5;padding-top:8px;color:#7b8490}</style></head><body><header><div class="brand">SKYTTERBOKA</div><h1>STEVNEOVERSIKT</h1><p>Navn: ${escapeHtml(profile.name || 'Ikke registrert')} &nbsp; Klubb: ${escapeHtml(profile.club || 'Ikke registrert')}</p></header>${sections || '<p>Ingen stevner er registrert ennå.</p>'}<footer>Skytterboka · Stevneoversikt · Eksportert ${new Date().toLocaleDateString('nb-NO')}</footer></body></html>`;
    try {
      if (Platform.OS === 'web') {
        const win = window.open('', '_blank');
        if (!win) { showMessage('Popup blokkert', 'Tillat popup-vinduer for å eksportere PDF.'); return; }
        win.document.open(); win.document.write(html); win.document.close();
        win.onload = () => { win.focus(); win.print(); };
        return;
      }
      const result = await Print.printToFileAsync({ html, width: 842, height: 595 });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(result.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
      else showMessage('PDF opprettet', result.uri);
    } catch {
      showMessage('Eksportfeil', 'Kunne ikke opprette stevneoversikten som PDF.');
    }
  }

  function renderCompetitions() {
    const disciplines = ['Hurtig', 'Standard', 'VM', 'NAIS', '10m luft'];
    const grouped = disciplines.map((name) => ({ name, items: competitions.filter((item) => item.discipline === name).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()) })).filter((group) => group.items.length > 0);
    return (
      <>
        <TouchableOpacity style={styles.backButton} onPress={() => setScreen('home')}><Text style={styles.backButtonText}>‹ Tilbake</Text></TouchableOpacity>
        <Text style={styles.pageTitle}>Stevneregistrering</Text>
        <Text style={styles.muted}>Registrer konkurranser separat fra treningsøktene.</Text>
        <View style={styles.card}>
          <Text style={styles.label}>DATO (ÅÅÅÅ-MM-DD)</Text>
          <TextInput style={styles.textInput} value={competitionDate} onChangeText={setCompetitionDate} placeholder="2026-12-07" placeholderTextColor="#687381" />
          <Text style={[styles.label, { marginTop: 14 }]}>SKYTEGREN</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{disciplines.map((name) => <TouchableOpacity key={name} style={[styles.disciplineTab, competitionDiscipline === name && styles.disciplineTabActive]} onPress={() => setCompetitionDiscipline(name)}><Text style={[styles.disciplineTabText, competitionDiscipline === name && styles.disciplineTabTextActive]}>{name}</Text></TouchableOpacity>)}</View>
          {competitionDiscipline !== '10m luft' && <><Text style={[styles.label, { marginTop: 14 }]}>KLASSE</Text><View style={{ flexDirection: 'row', gap: 8 }}>{(['Fin', 'Grov'] as const).map((value) => <TouchableOpacity key={value} style={[styles.weaponOption, { flex: 1 }, competitionClass === value && styles.selectedOption]} onPress={() => setCompetitionClass(value)}><Text style={styles.optionText}>{value}</Text></TouchableOpacity>)}</View></>}
          <Text style={[styles.label, { marginTop: 14 }]}>VÅPEN</Text>
          {weapons.map((weapon) => <TouchableOpacity key={weapon.id} style={[styles.weaponOption, competitionWeaponId === weapon.id && styles.selectedOption]} onPress={() => setCompetitionWeaponId(weapon.id)}><Text style={styles.optionText}>{weapon.name}{weapon.isClubWeapon ? ' · Klubbvåpen' : ''}</Text><Text style={styles.optionText}>{competitionWeaponId === weapon.id ? '✓' : '○'}</Text></TouchableOpacity>)}
          <Text style={[styles.label, { marginTop: 14 }]}>RESULTAT</Text>
          <TextInput style={styles.textInput} value={competitionResult} onChangeText={setCompetitionResult} placeholder="Poeng / resultat" placeholderTextColor="#687381" />
          <TouchableOpacity style={styles.newButton} onPress={saveCompetition}><Text style={styles.newButtonText}>LAGRE STEVNE</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.pauseButton, { marginTop: 10 }]} onPress={exportCompetitionsPdf}><Text style={styles.pauseButtonText}>EKSPORTER STEVNEOVERSIKT (PDF)</Text></TouchableOpacity>
        </View>
        <Text style={styles.sectionTitle}>Registrerte stevner</Text>
        {grouped.length === 0 ? <View style={styles.card}><Text style={styles.muted}>Ingen stevner registrert ennå.</Text></View> : grouped.map((group) => <View key={group.name}><Text style={styles.sectionTitle}>{group.name}</Text>{group.items.map((item) => <View key={item.id} style={styles.historyCard}><View style={styles.historyTop}><Text style={styles.menuTitle}>{formatDate(item.date)}</Text><Text style={styles.historyScore}>{item.result}</Text></View><Text style={styles.muted}>{item.classType || '–'} · {item.weaponName}</Text></View>)}</View>)}
      </>
    );
  }

  async function installApp() {
    if (installPromptEvent) {
      installPromptEvent.prompt();
      await installPromptEvent.userChoice;
      setInstallPromptEvent(null);
      return;
    }
    showMessage('Legg til på startskjerm', 'På iPhone: åpne Del-menyen i Safari og velg «Legg til på Hjem-skjerm». På Android: åpne nettlesermenyen og velg «Installer app» eller «Legg til på startskjerm».');
  }

  async function addWeapon() {

    const name = newWeapon.trim();



    if (!name) {

      showMessage('Mangler navn', 'Skriv inn et våpennavn.');

      return;

    }



    const weapon: Weapon = {

      id: Date.now().toString(),

      name, type: newWeaponType, brand: newWeaponBrand.trim(), caliber: newWeaponCaliber, isClubWeapon: newWeaponIsClub,
    };



    try {

      await saveWeapons([...weapons, weapon]);

      setSelectedWeapon(weapon.id);

      setNewWeapon(''); setNewWeaponBrand(''); setNewWeaponType('Pistol'); setNewWeaponCaliber('Luft'); setNewWeaponIsClub(false);

      showMessage('Våpen lagt til', `${name} er registrert.`);

    } catch (error) {

      showMessage('Feil', 'Kunne ikke lagre våpenet.');

    }

  }



  if (loading) {

    return (

      <SafeAreaView style={styles.container}>

        <StatusBar style="light" />

        <View style={styles.center}>

          <Text style={styles.logo}>SKYTTERBOKA</Text>

          <Text style={styles.muted}>Laster data...</Text>

        </View>

      </SafeAreaView>

    );

  }



  // DASHBOARD

  function renderHome() {

    const latest = sessions[0];



    return (

      <>

        <View style={styles.header}>

          <View>

            <Text style={styles.logo}>SKYTTERBOKA</Text>

            <Text style={styles.subtitle}>

              DIN PERSONLIGE TRENINGSLOGG

            </Text>

          </View>

          <Text style={styles.target}>◎</Text>

        </View>



        <View style={styles.card}>

          <Text style={styles.label}>SISTE TRENINGSØKT</Text>



          {latest ? (

            <>

              <Text style={styles.bigNumber}>{latest.total}</Text>

              <Text style={styles.muted}>

                {latest.discipline} · {latest.shots} skudd

              </Text>

              <Text style={styles.muted}>

                {formatDate(latest.date)} · {formatTime(latest.duration)}

              </Text>

              <Text style={styles.muted}>

                {latest.weaponName}

              </Text>

            </>

          ) : (

            <>

              <Text style={styles.emptyTitle}>

                Ingen økter ennå

              </Text>

              <Text style={styles.muted}>

                Dine resultater vil vises her.

              </Text>

            </>

          )}

        </View>



        <TouchableOpacity

          style={styles.newButton}

          onPress={openNewSession}

        >

          <Text style={styles.newButtonText}>

            +  NY TRENINGSØKT

          </Text>

        </TouchableOpacity>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Hurtigregistrering</Text>
          <Text style={styles.muted}>Registrer en treningsdag uten tidtaking eller poeng.</Text>
          <TouchableOpacity style={styles.secondaryButton} onPress={() => { setQuickShotsInput(''); setQuickWeaponId(''); setQuickNeedsWeapon(false); setQuickModalVisible(true); }}>
            <Text style={styles.secondaryButtonText}>HURTIGREGISTRERING</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Registrer skudd</Text>
          <Text style={styles.muted}>Legg skudd direkte til våpenets total, uten å opprette en treningsøkt.</Text>
          <TouchableOpacity style={styles.secondaryButton} onPress={() => { setShotsInput(''); setShotsWeaponId(weapons[0]?.id ?? ''); setShotsModalVisible(true); }}>
            <Text style={styles.secondaryButtonText}>REGISTRER SKUDD</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Stevner</Text>
          <Text style={styles.muted}>Registrer resultater fra konkurranser og eksporter oversikten.</Text>
          <TouchableOpacity style={styles.secondaryButton} onPress={() => setScreen('competitions')}>
            <Text style={styles.secondaryButtonText}>STEVNEREGISTRERING</Text>
          </TouchableOpacity>
        </View>



        <View style={styles.menu}>

          <TouchableOpacity
            style={styles.menuCard}
            onPress={() => setScreen('history')}
          >
            <Text style={styles.menuIcon}>◷</Text>
            <Text style={styles.menuTitle}>Poenghistorikk</Text>
            <Text style={styles.muted}>Økter med registrerte resultater</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.menuCard}
            onPress={() => setScreen('nonScoringHistory')}
          >
            <Text style={styles.menuIcon}>◴</Text>
            <Text style={styles.menuTitle}>Trening uten poeng</Text>
            <Text style={styles.muted}>Økter uten poeng og avbrutte økter</Text>
          </TouchableOpacity>



          <TouchableOpacity

            style={styles.menuCard}

            onPress={() => setScreen('weapons')}

          >

            <Text style={styles.menuIcon}>◎</Text>

            <Text style={styles.menuTitle}>Våpen</Text>

            <Text style={styles.muted}>Mitt utstyr</Text>

          </TouchableOpacity>



          <TouchableOpacity style={styles.menuCard} onPress={() => setScreen('maintenance')}>
            <Text style={styles.menuIcon}>🔧</Text>
            <Text style={styles.menuTitle}>Vedlikehold</Text>
            <Text style={styles.muted}>Vedlikeholdslogg</Text>
          </TouchableOpacity>

          <TouchableOpacity

            style={styles.menuCard}

            onPress={() => setScreen('settings')}

          >

            <Text style={styles.menuIcon}>⚙</Text>

            <Text style={styles.menuTitle}>Innstillinger</Text>

            <Text style={styles.muted}>Data og nullstilling</Text>

          </TouchableOpacity>

        </View>

      </>

    );

  }



  // NY TRENINGSØKT

  function renderNewSession() {

    return (

      <>

        <Text style={styles.pageTitle}>Ny treningsøkt</Text>

        <Text style={styles.muted}>

          {new Date().toLocaleDateString('nb-NO')} ·{' '}

          {new Date().toLocaleTimeString('nb-NO', {

            hour: '2-digit',

            minute: '2-digit',

          })}

        </Text>



        <View style={styles.card}>
          <TouchableOpacity style={[styles.weaponOption, noScoreMode && styles.selectedOption]} onPress={() => { if (!started) setNoScoreMode(!noScoreMode); }}><Text style={styles.optionText}>Treningsøkt uten poengregistrering</Text><Text style={styles.optionText}>{noScoreMode ? '✓' : '○'}</Text></TouchableOpacity>
        </View>

        <View style={styles.card}>

          <Text style={styles.label}>SKYTEGREN</Text>
          {[DISCIPLINE, PLINKING].map((item) => (
            <TouchableOpacity key={item} style={[styles.weaponOption, discipline === item && styles.selectedOption]} onPress={() => { if (!started) setDiscipline(item); }}>
              <Text style={styles.optionText}>{item}</Text><Text style={styles.optionText}>{discipline === item ? '✓' : '○'}</Text>
            </TouchableOpacity>
          ))}

        </View>



        {!noScoreMode && <View style={styles.card}>

          <Text style={styles.label}>VELG VÅPEN</Text>



          {weapons.map((weapon) => (

            <TouchableOpacity

              key={weapon.id}

              style={[

                styles.weaponOption,

                selectedWeapon === weapon.id && styles.selectedOption,

              ]}

              onPress={() => {

                if (!started) setSelectedWeapon(weapon.id);

              }}

            >

              <Text style={styles.optionText}>{weapon.name}</Text>

              <Text style={styles.optionText}>

                {selectedWeapon === weapon.id ? '✓' : '○'}

              </Text>

            </TouchableOpacity>

          ))}

        </View>}



        <View style={styles.card}>

          <Text style={styles.label}>TIDTAKING</Text>

          <Text style={styles.timer}>{formatTime(elapsed)}</Text>



          {!started ? (
            <TouchableOpacity style={styles.newButton} onPress={startTimer}>
              <Text style={styles.newButtonText}>▶  START SKYTING</Text>
            </TouchableOpacity>
          ) : isRunning ? (
            <TouchableOpacity style={styles.pauseButton} onPress={pauseTimer}>
              <Text style={styles.pauseButtonText}>Ⅱ  STOPP TID / PAUSE</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.newButton} onPress={startTimer}>
              <Text style={styles.newButtonText}>▶  FORTSETT TID</Text>
            </TouchableOpacity>
          )}
          {started && (
            <Text style={styles.successText}>
              ●  {isRunning ? 'Tidtaking pågår' : 'Tidtaking pauset'} · {pauseCount} pauser
            </Text>
          )}
        </View>



        {started && (

          <>

            {!noScoreMode && (discipline === PLINKING ? (
              <View style={styles.card}>
                <Text style={styles.label}>REGISTRER TREFF</Text>
                <Text style={styles.muted}>Fem skudd per serie · hele poeng fra 0 til 10. Nye serier kommer automatisk.</Text>
                {plinkingSeries.map((group, groupIndex) => (
                  <View key={groupIndex} style={{ marginTop: 14 }}>
                    <Text style={styles.seriesLabel}>Serie {groupIndex + 1}</Text>
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 7 }}>
                      {group.map((value, shotIndex) => {
                        const index = groupIndex * 5 + shotIndex;
                        return <TextInput
                          key={index}
                          style={[styles.scoreInput, { flex: 1, minWidth: 0, textAlign: 'center' }]}
                          value={shotValues[index]}
                          onChangeText={(text) => {
                            updateShot(index, text);
                          }}
                          keyboardType="number-pad"
                          placeholder="0–10"
                          placeholderTextColor="#687381"
                          maxLength={2}
                        />;
                      })}
                      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}><Text style={styles.muted}>Sum</Text><Text style={styles.optionText}>{plinkingTotals[groupIndex]} / 50</Text></View>
                    </View>
                  </View>
                ))}
                <View style={styles.totalRow}><Text style={styles.label}>TOTALSUM</Text><Text style={styles.totalNumber}>{total} / {enteredShots.length * 10}</Text></View>
                <Text style={styles.muted}>{enteredShots.length} treff registrert</Text>
              </View>
            ) : (
              <View style={styles.card}>
                <Text style={styles.label}>REGISTRER SERIER</Text>
                <Text style={styles.muted}>Legg inn poengsummen for hver serie på 10 skudd.</Text>
                {series.map((value, index) => (
                  <View key={index} style={styles.seriesRow}>
                    <Text style={styles.seriesLabel}>Serie {index + 1}</Text>
                    <TextInput
                      style={styles.scoreInput}
                      value={value}
                      onChangeText={(text) => updateSeries(index, text)}
                      keyboardType="decimal-pad"
                      placeholder="0–100"
                      placeholderTextColor="#687381"
                      maxLength={5}
                    />
                    <Text style={styles.seriesShots}>10 skudd</Text>
                  </View>
                ))}
                <View style={styles.totalRow}><Text style={styles.label}>TOTALSUM</Text><Text style={styles.totalNumber}>{total.toFixed(1)} / 600</Text></View>
                <Text style={styles.muted}>{completedSeries} av 6 serier registrert</Text>
              </View>
            ))}

            <TextInput style={[styles.textInput, { minHeight: 44, marginBottom: 12 }]} value={sessionNote} onChangeText={setSessionNote} placeholder="Notat (valgfritt)" placeholderTextColor="#687381" />
            <TouchableOpacity style={[styles.pauseButton, { marginBottom: 10 }]} onPress={abortSession}><Text style={styles.pauseButtonText}>AVSLUTT SOM AVBRUTT</Text></TouchableOpacity>

            <TouchableOpacity

              style={[

                styles.finishButton,

                !noScoreMode && !allSeriesEntered && styles.disabledButton,

              ]}

              onPress={finishSession}

              disabled={!noScoreMode && !allSeriesEntered}

            >

              <Text style={styles.finishButtonText}>

                AVSLUTT OG LAGRE ØKT

              </Text>

            </TouchableOpacity>

          </>

        )}

      </>

    );

  }



  async function exportHistoryExcel() {
    try {
      const workbook = XLSX.utils.book_new();
      const rows: (string | number | null)[][] = [
        ['SKYTTERBOKA'],
        ['TRENINGSOVERSIKT'],
        ['Navn', profile.name || 'Ikke registrert'],
        ['Klubb', profile.club || 'Ikke registrert'],
        ['Eksportert', new Date().toLocaleDateString('nb-NO')],
        [],
      ];
      const disciplines: string[] = Array.from(new Set<string>(sessions.map((session) => session.discipline))).sort((a, b) => a.localeCompare(b, 'nb'));
      for (const disciplineName of disciplines) {
        rows.push([disciplineName.toUpperCase()]);
        rows.push(['Dato', 'Våpen', 'Skudd', 'Poeng', 'Varighet', 'Status', 'Notat']);
        const disciplineRows = sessions
          .filter((session) => session.discipline === disciplineName)
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        for (const session of disciplineRows) {
          const status = session.status === 'aborted' ? 'Avbrutt' : session.status === 'no-score' ? 'Uten poeng' : 'Fullført';
          rows.push([
            new Date(session.date).toLocaleDateString('nb-NO'),
            session.weaponName || 'Ikke valgt',
            session.shots,
            session.status === 'no-score' ? '' : session.total,
            formatTime(session.duration),
            status,
            session.note ?? '',
          ]);
        }
        rows.push([]);
      }
      if (disciplines.length === 0) {
        rows.push(['Ingen treningsøkter er registrert ennå.']);
      }

      const sheet = XLSX.utils.aoa_to_sheet(rows);
      sheet['!cols'] = [
        { wch: 14 }, { wch: 24 }, { wch: 10 }, { wch: 12 },
        { wch: 14 }, { wch: 16 }, { wch: 42 },
      ];
      sheet['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 6 } },
      ];
      XLSX.utils.book_append_sheet(workbook, sheet, 'Treningsoversikt');
      const base64 = XLSX.write(workbook, { bookType: 'xlsx', type: 'base64' });
      const filename = `skytterboka-treningsoversikt-${new Date().toISOString().slice(0, 10)}.xlsx`;

      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        return;
      }

      if (!(await Sharing.isAvailableAsync())) {
        showMessage('Eksport ikke tilgjengelig', 'Deling av filer støttes ikke på denne enheten.');
        return;
      }
      const directory = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
      if (!directory) throw new Error('Fant ingen mappe for midlertidige filer.');
      const fileUri = `${directory}${filename}`;
      await FileSystem.writeAsStringAsync(fileUri, base64, { encoding: FileSystem.EncodingType.Base64 });
      await Sharing.shareAsync(fileUri, {
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        dialogTitle: 'Del Skytterboka – treningsoversikt',
        UTI: 'org.openxmlformats.spreadsheetml.sheet',
      });
    } catch (error) {
      console.error('Excel-eksport feilet', error);
      showMessage('Eksportfeil', 'Kunne ikke opprette eller dele Excel-filen.');
    }
  }

  async function exportHistoryPdf() {
    try {
      const escapeHtml = (value: unknown) => String(value ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      const disciplines = Array.from(new Set<string>(sessions.map((session) => session.discipline)))
        .sort((a, b) => a.localeCompare(b, 'nb'));
      const sections = disciplines.map((disciplineName) => {
        const rows = sessions
          .filter((session) => session.discipline === disciplineName)
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        const completed = rows.filter((session) => (session.status ?? 'completed') === 'completed');
        const totalShots = completed.reduce((sum, session) => sum + (Number(session.shots) || 0), 0);
        const best = completed.length ? Math.max(...completed.map((session) => Number(session.total) || 0)) : null;
        const tableRows = rows.map((session) => {
          const status = session.status === 'aborted' ? 'Avbrutt' : session.status === 'no-score' ? 'Uten poeng' : 'Fullført';
          return `<tr>
            <td>${escapeHtml(new Date(session.date).toLocaleDateString('nb-NO'))}</td>
            <td>${escapeHtml(session.weaponName || 'Ikke valgt')}</td>
            <td class="num">${escapeHtml(session.shots)}</td>
            <td class="num">${session.status === 'no-score' ? '–' : escapeHtml(session.total)}</td>
            <td>${escapeHtml(formatTime(session.duration))}</td>
            <td>${escapeHtml(status)}</td>
            <td>${escapeHtml(session.note || '')}</td>
          </tr>`;
        }).join('');
        return `<section class="discipline">
          <h2>${escapeHtml(disciplineName)}</h2>
          <div class="summary">${completed.length} poengøkter &nbsp; • &nbsp; ${totalShots} skudd &nbsp; • &nbsp; Personlig rekord: ${best === null ? '–' : best}</div>
          <table><thead><tr><th>Dato</th><th>Våpen</th><th>Skudd</th><th>Poeng</th><th>Tid</th><th>Status</th><th>Merknad</th></tr></thead><tbody>${tableRows || '<tr><td colspan="7">Ingen økter registrert</td></tr>'}</tbody></table>
        </section>`;
      }).join('');
      const totalSessions = sessions.length;
      const completedSessions = sessions.filter((session) => (session.status ?? 'completed') === 'completed');
      const totalShots = completedSessions.reduce((sum, session) => sum + (Number(session.shots) || 0), 0);
      const totalDuration = sessions.reduce((sum, session) => sum + (Number(session.duration) || 0), 0);
      const html = `<!DOCTYPE html><html lang="no"><head><meta charset="utf-8" />
        <style>
          @page { size: A4 landscape; margin: 14mm; }
          * { box-sizing: border-box; }
          body { font-family: Arial, Helvetica, sans-serif; color: #202833; font-size: 10px; }
          header { border-bottom: 3px solid #f59e0b; padding-bottom: 12px; margin-bottom: 16px; }
          .brand { color: #d97706; font-size: 23px; font-weight: 800; letter-spacing: 1.5px; }
          h1 { font-size: 15px; margin: 3px 0 12px; letter-spacing: 1px; }
          .identity { display: flex; gap: 35px; color: #4b5563; font-size: 11px; }
          .identity strong { color: #202833; }
          .totals { display: flex; gap: 25px; background: #f3f4f6; border-radius: 5px; padding: 9px 12px; margin: 14px 0 18px; font-size: 10px; }
          h2 { font-size: 13px; margin: 18px 0 4px; color: #b45309; text-transform: uppercase; }
          .summary { color: #596575; margin-bottom: 7px; font-size: 9px; }
          table { width: 100%; border-collapse: collapse; table-layout: auto; }
          th { background: #27313d; color: white; text-align: left; font-weight: 700; padding: 7px 6px; }
          td { border-bottom: 1px solid #d9dee5; padding: 6px; vertical-align: top; }
          tbody tr:nth-child(even) { background: #f7f8fa; }
          .num { text-align: left; font-variant-numeric: tabular-nums; }
          .discipline { page-break-inside: avoid; margin-bottom: 12px; }
          footer { margin-top: 18px; padding-top: 7px; border-top: 1px solid #d9dee5; color: #7b8490; font-size: 8px; }
          .return-app { display: inline-block; margin: 0 0 16px; padding: 10px 14px; border: 0; border-radius: 6px; background: #27313d; color: #fff; font-size: 14px; font-weight: 700; cursor: pointer; }
          @media print { .return-app { display: none !important; } }
        </style></head><body>
        <button class="return-app" onclick="closeReport()">← Tilbake til Skytterboka</button>
        <script>function closeReport() { if (window.opener && !window.opener.closed) { window.opener.focus(); window.close(); return; } window.close(); setTimeout(function () { if (!window.closed && window.history.length > 1) window.history.back(); }, 150); }</script>
        <header><div class="brand">SKYTTERBOKA</div><h1>TRENINGSLOGG</h1>
          <div class="identity"><span><strong>Navn:</strong> ${escapeHtml(profile.name || 'Ikke registrert')}</span><span><strong>Klubb:</strong> ${escapeHtml(profile.club || 'Ikke registrert')}</span><span><strong>Eksportert:</strong> ${new Date().toLocaleDateString('nb-NO')}</span></div>
        </header>
        <div class="totals"><span><strong>${totalSessions}</strong> registrerte økter</span><span><strong>${totalShots}</strong> skudd i fullførte poengøkter</span><span><strong>${formatTime(totalDuration)}</strong> samlet treningstid</span></div>
        ${sections || '<p>Ingen treningsøkter er registrert ennå.</p>'}
        <footer>Skytterboka · Treningslogg · Generert ${new Date().toLocaleString('nb-NO')}</footer>
        </body></html>`;

      if (Platform.OS === 'web') {
        // Expo Print on web prints the current app page rather than the supplied
        // HTML in some browser/runtime combinations. Open a dedicated document.
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
          showMessage('Popup blokkert', 'Tillat popup-vinduer for Skytterboka, og prøv eksporten igjen.');
          return;
        }
        printWindow.document.open();
        printWindow.document.write(html);
        printWindow.document.close();
        printWindow.addEventListener('load', () => {
          printWindow.focus();
          printWindow.print();
        }, { once: true });
        return;
      }
      const result = await Print.printToFileAsync({ html, width: 842, height: 595 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(result.uri, {
          mimeType: 'application/pdf',
          dialogTitle: 'Del Skytterboka – treningslogg',
          UTI: 'com.adobe.pdf',
        });
      } else {
        showMessage('PDF opprettet', `PDF-filen er lagret her: ${result.uri}`);
      }
    } catch (error) {
      console.error('PDF-eksport feilet', error);
      showMessage('Eksportfeil', 'Kunne ikke opprette treningsrapporten som PDF.');
    }
  }

  // HISTORIKK
  function renderHistory() {
    const disciplines = Array.from(new Set(sessions.map((session) => session.discipline))).sort();
    const availableDisciplines = disciplines.length > 0 ? disciplines : [DISCIPLINE];
    const activeDiscipline = availableDisciplines.includes(selectedHistoryDiscipline)
      ? selectedHistoryDiscipline
      : availableDisciplines[0];
    const disciplineSessions = sessions
      .filter((session) => session.discipline === activeDiscipline && (session.status ?? 'completed') === 'completed')
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const chartSessions = [...disciplineSessions];
    const chartWidth = Math.max(340, 70 * chartSessions.length + 40);
    const chartMax = activeDiscipline === PLINKING ? 500 : 600;
    const totalShots = disciplineSessions.reduce((sum, session) => sum + session.shots, 0);
    const bestScore = disciplineSessions.length > 0
      ? Math.max(...disciplineSessions.map((session) => session.total))
      : 0;
    const averageScore = disciplineSessions.length > 0
      ? disciplineSessions.reduce((sum, session) => sum + session.total, 0) / disciplineSessions.length
      : 0;
    const chartPoints = chartSessions.map((session, index) => {
      const x = chartSessions.length === 1 ? chartWidth / 2 : 38 + (index * (chartWidth - 76)) / (chartSessions.length - 1);
      const y = 180 - (Math.max(0, Math.min(chartMax, session.total)) / chartMax) * 156;
      return { x, y, session };
    });
    const chartLinePoints = chartPoints.map((point) => `${point.x},${point.y}`).join(' ');
    const averageY = 180 - (Math.max(0, Math.min(chartMax, averageScore)) / chartMax) * 156;
    const recordY = 180 - (Math.max(0, Math.min(chartMax, bestScore)) / chartMax) * 156;

    return (
      <>
        <Text style={styles.pageTitle}>Treningshistorikk</Text>
        <TouchableOpacity style={[styles.pauseButton, { marginBottom: 12 }]} onPress={exportHistoryPdf}><Text style={styles.pauseButtonText}>EKSPORTER TRENINGSLOGG (PDF)</Text></TouchableOpacity>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.disciplineTabs}>
          {availableDisciplines.map((discipline) => (
            <TouchableOpacity
              key={discipline}
              style={[styles.disciplineTab, activeDiscipline === discipline && styles.disciplineTabActive]}
              onPress={() => setSelectedHistoryDiscipline(discipline)}
            >
              <Text style={[styles.disciplineTabText, activeDiscipline === discipline && styles.disciplineTabTextActive]}>
                {discipline}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={styles.card}>
          <Text style={styles.label}>TOTALT ANTALL SKUDD · {activeDiscipline.toUpperCase()}</Text>
          <Text style={styles.bigNumber}>{totalShots}</Text>
          <Text style={styles.muted}>{sessions.filter((session) => session.discipline === activeDiscipline).length} registrerte økter · {formatTime(sessions.filter((session) => session.discipline === activeDiscipline).reduce((sum, session) => sum + session.duration, 0))} treningstid</Text>
          {disciplineSessions.length > 0 && (
            <View style={styles.historyStatsRow}>
              <View style={styles.historyStat}>
                <Text style={styles.label}>PERSONLIG REKORD</Text>
                <Text style={styles.historyStatNumber}>{bestScore.toFixed(1)}</Text>
              </View>
              <View style={styles.historyStat}>
                <Text style={styles.label}>GJENNOMSNITT</Text>
                <Text style={styles.historyStatNumber}>{averageScore.toFixed(1)}</Text>
              </View>
            </View>
          )}
        </View>

        {disciplineSessions.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Resultatutvikling</Text>
            <Text style={styles.muted}>De siste {chartSessions.length} øktene · maks {chartMax} poeng</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator style={styles.lineChartWrap}>
              <Svg width={chartWidth} height={232} viewBox={`0 0 ${chartWidth} 232`}>
                {(chartMax === 500 ? [0, 100, 200, 300, 400, 500] : [0, 200, 400, 600]).map((value) => {
                  const y = 180 - (value / chartMax) * 156;
                  return (
                    <React.Fragment key={value}>
                      <Line x1="32" y1={y} x2={chartWidth - 6} y2={y} stroke="#3A4552" strokeWidth="1" />
                      <SvgText x="25" y={y + 4} fill="#8D98A5" fontSize="10" textAnchor="end">{value}</SvgText>
                    </React.Fragment>
                  );
                })}
                <Line x1="32" y1={averageY} x2={chartWidth - 6} y2={averageY} stroke="#4299E1" strokeWidth="2" strokeDasharray="6 5" />
                <Line x1="32" y1={recordY} x2={chartWidth - 6} y2={recordY} stroke="#36B878" strokeWidth="2" strokeDasharray="6 5" />
                {chartPoints.length > 1 && <Polyline points={chartLinePoints} fill="none" stroke="#F5A623" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />}
                {chartPoints.map((point) => (
                  <React.Fragment key={point.session.id}>
                    <Circle cx={point.x} cy={point.y} r="5" fill="#F5A623" stroke="#242B34" strokeWidth="2" />
                    <SvgText x={point.x} y={Math.max(12, point.y - 11)} fill="#E8EDF2" fontSize="10" fontWeight="700" textAnchor="middle">{point.session.total.toFixed(0)}</SvgText>
                    <SvgText x={point.x} y="205" fill="#8D98A5" fontSize="9" textAnchor="middle">{new Date(point.session.date).toLocaleDateString('nb-NO', { day: '2-digit', month: '2-digit' })}</SvgText>
                  </React.Fragment>
                ))}
              </Svg>
            </ScrollView>
            <View style={styles.chartLegend}>
              <View style={styles.chartLegendItem}><View style={[styles.legendDot, { backgroundColor: '#F5A623' }]} /><Text style={styles.chartLegendText}>Resultat</Text></View>
              <View style={styles.chartLegendItem}><View style={[styles.legendDot, { backgroundColor: '#4299E1' }]} /><Text style={styles.chartLegendText}>Gjennomsnitt</Text></View>
              <View style={styles.chartLegendItem}><View style={[styles.legendDot, { backgroundColor: '#36B878' }]} /><Text style={styles.chartLegendText}>Personlig rekord</Text></View>
            </View>
          </View>
        )}

        {disciplineSessions.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.emptyTitle}>Ingen tidligere økter</Text>
            <Text style={styles.muted}>Fullfør en treningsøkt i denne grenen for å starte historikken.</Text>
          </View>
        ) : (
          <>
            <Text style={styles.sectionTitle}>Økter</Text>
            {disciplineSessions.map((session) => (
              <View key={session.id} style={styles.historyCard}>
                <View style={styles.historyTop}>
                  <Text style={styles.menuTitle}>{formatDate(session.date)}</Text>
                  <Text style={styles.historyScore}>{session.total} poeng</Text>
                </View>
                <Text style={styles.muted}>Våpen: {session.weaponName}</Text>
                <Text style={styles.muted}>
                  {session.shots} skudd · {formatTime(session.duration)} · {session.pauses ?? 0} pauser
                </Text>
                <TouchableOpacity onPress={() => deleteSession(session)}><Text style={{ color: '#E56B6F', marginTop: 10, fontWeight: '700' }}>SLETT ØKT</Text></TouchableOpacity>
                <View style={styles.seriesSummary}>
                  {session.series.map((score, index) => (
                    <View key={index} style={styles.smallSeries}>
                      <Text style={styles.muted}>S{index + 1}</Text>
                      <Text style={styles.optionText}>{score}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ))}
          </>
        )}

      </>
    );
  }

  function renderNonScoringHistory() {
    const nonScoringSessions = sessions
      .filter((session) => ['aborted', 'no-score'].includes(session.status ?? ''))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    return (
      <>
        <Text style={styles.pageTitle}>Trening uten poeng</Text>
        <Text style={[styles.muted, { marginBottom: 14 }]}>Disse øktene lagres separat fra poengøktene og påvirker ikke poenggjennomsnitt eller personlige rekorder.</Text>
        <TouchableOpacity style={[styles.pauseButton, { marginBottom: 12 }]} onPress={exportHistoryPdf}>
          <Text style={styles.pauseButtonText}>EKSPORTER TRENINGSLOGG (PDF)</Text>
        </TouchableOpacity>
        {nonScoringSessions.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.emptyTitle}>Ingen økter registrert</Text>
            <Text style={styles.muted}>Treningsøkter uten poeng og avbrutte økter vises her.</Text>
          </View>
        ) : nonScoringSessions.map((session) => (
          <View key={session.id} style={styles.historyCard}>
            <View style={styles.historyTop}>
              <Text style={styles.menuTitle}>{formatDate(session.date)}</Text>
              <Text style={styles.historyScore}>{session.status === 'aborted' ? 'Avbrutt' : 'Uten poeng'}</Text>
            </View>
            <Text style={styles.muted}>{session.discipline}</Text>
            <Text style={styles.muted}>Våpen: {session.weaponName || 'Ikke valgt'} · {formatTime(session.duration)}</Text>
            {!!session.note && <Text style={styles.muted}>Notat: {session.note}</Text>}
            <TouchableOpacity onPress={() => deleteSession(session)}>
              <Text style={{ color: '#E56B6F', marginTop: 10, fontWeight: '700' }}>SLETT ØKT</Text>
            </TouchableOpacity>
          </View>
        ))}
      </>
    );
  }

  function renderWeapons() {
    return (
      <>
        <Text style={styles.pageTitle}>Mine våpen</Text>
        {weapons.map((weapon) => (
          <View key={weapon.id} style={styles.card}>
            <Text style={styles.menuTitle}>{weapon.name}{(weapon.isClubWeapon || weapon.id === 'club-1') ? ' · Klubbvåpen' : ''}</Text>
            <Text style={styles.muted}>{weapon.type ?? 'Pistol'} · {weapon.brand ?? 'Ukjent merke'} · {weapon.caliber ?? 'Luft'}</Text>
            <Text style={styles.bigNumber}>{totalForWeapon(weapon.id)}</Text>
            <Text style={styles.muted}>Totalt registrerte skudd</Text>
            <TouchableOpacity onPress={() => removeWeapon(weapon)}><Text style={{ color: '#E56B6F', marginTop: 12, fontWeight: '700' }}>FJERN VÅPEN</Text></TouchableOpacity>
          </View>
        ))}
        <View style={styles.card}>
          <Text style={styles.label}>LEGG TIL VÅPEN</Text>
          <TextInput style={styles.textInput} value={newWeapon} onChangeText={setNewWeapon} placeholder="Våpennavn / modell" placeholderTextColor="#687381" />
          <TextInput style={styles.textInput} value={newWeaponBrand} onChangeText={setNewWeaponBrand} placeholder="Merke" placeholderTextColor="#687381" />
          <Text style={styles.label}>VÅPENTYPE</Text><View style={{ flexDirection: 'row', gap: 8 }}><TouchableOpacity style={[styles.weaponOption, { flex: 1 }, newWeaponType === 'Pistol' && styles.selectedOption]} onPress={() => setNewWeaponType('Pistol')}><Text style={styles.optionText}>Pistol</Text></TouchableOpacity><TouchableOpacity style={[styles.weaponOption, { flex: 1 }, newWeaponType === 'Revolver' && styles.selectedOption]} onPress={() => setNewWeaponType('Revolver')}><Text style={styles.optionText}>Revolver</Text></TouchableOpacity></View>
          <TouchableOpacity style={styles.checkRow} onPress={() => setNewWeaponIsClub(!newWeaponIsClub)}><View style={[styles.checkbox, newWeaponIsClub && styles.checkboxChecked]}>{newWeaponIsClub ? <Text style={styles.checkboxTick}>✓</Text> : null}</View><Text style={styles.optionText}>Dette er et klubbvåpen (utelates fra vedlikeholdsloggen)</Text></TouchableOpacity>
          <Text style={styles.label}>KALIBER</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{CALIBERS.map((c) => <TouchableOpacity key={c} style={[styles.disciplineTab, newWeaponCaliber === c && styles.disciplineTabActive]} onPress={() => setNewWeaponCaliber(c)}><Text style={[styles.disciplineTabText, newWeaponCaliber === c && styles.disciplineTabTextActive]}>{c}</Text></TouchableOpacity>)}</View>
          <TouchableOpacity style={styles.newButton} onPress={addWeapon}>
            <Text style={styles.newButtonText}>+  LEGG TIL VÅPEN</Text>
          </TouchableOpacity>
        </View>
      </>
    );
  }

  async function exportAllDataPdf() {
    const escapeHtml = (value: unknown) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const safeDate = (value: string | undefined) => value ? escapeHtml(formatDate(value)) : '–';
    const cell = (value: unknown) => `<td>${escapeHtml(value === undefined || value === null || value === '' ? '–' : value)}</td>`;
    const table = (headers: string[], rows: string[][]) => rows.length
      ? `<table><thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((row) => `<tr>${row.join('')}</tr>`).join('')}</tbody></table>`
      : '<p class="empty">Ingen registreringer.</p>';
    const statusLabel = (status?: SessionStatus) => status === 'aborted' ? 'Avbrutt' : status === 'no-score' ? 'Uten poeng' : 'Fullført';
    const durationLabel = (seconds: number) => formatTime(Math.max(0, Number(seconds) || 0));

    try {
      // Les pågående kladd direkte fra lagringen slik at også en ikke-ferdig økt blir med.
      const savedDraft = await AsyncStorage.getItem(DRAFT_KEY);
      let draft: any = null;
      if (savedDraft) {
        try { draft = JSON.parse(savedDraft); } catch { draft = null; }
      }

      const sessionRows = [...sessions]
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
        .map((item) => [
          cell(safeDate(item.date)), cell(item.discipline), cell(statusLabel(item.status)),
          cell(item.weaponName || 'Ikke valgt'), cell(item.shots), cell(item.total),
          cell(durationLabel(item.duration)), cell((item.series || []).join(' / ')),
          cell(item.note || ''),
        ]);

      const competitionRows = [...competitions]
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
        .map((item) => [cell(safeDate(item.date)), cell(item.discipline), cell(item.classType || '–'), cell(item.weaponName), cell(item.result)]);

      const weaponRows = weapons.map((weapon) => [
        cell(weapon.name), cell(weapon.type || '–'), cell(weapon.brand || '–'),
        cell(weapon.caliber || '–'), cell(weapon.isClubWeapon ? 'Klubbvåpen' : 'Privat'),
        cell(totalForWeapon(weapon.id)), cell(shotsSinceMaintenance(weapon.id)),
      ]);

      const manualShotRows = [...manualShotCounts]
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
        .map((entry) => {
          const weapon = weapons.find((item) => item.id === entry.weaponId);
          return [cell(safeDate(entry.date)), cell(weapon?.name || 'Våpen fjernet'), cell(entry.shots)];
        });

      const maintenanceRows = [...maintenanceEntries]
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
        .map((entry) => [
          cell(safeDate(entry.date)), cell(entry.weaponName), cell(entry.tasks?.join(', ') || '–'),
          cell(entry.totalShotsAtService), cell(entry.note || ''),
        ]);

      const draftSection = draft?.started
        ? `<section><h2>Pågående økt – ikke lagret</h2>${table(['Status', 'Disiplin', 'Våpen', 'Startet', 'Registrert tid', 'Pause(r)', 'Notat'], [[
            cell(draft.isRunning ? 'Pågår' : 'Pauset'), cell(draft.discipline || '–'),
            cell(weapons.find((w) => w.id === draft.selectedWeapon)?.name || 'Ikke valgt'),
            cell(draft.startTimestamp ? safeDate(new Date(draft.startTimestamp).toISOString()) : '–'),
            cell(durationLabel(draft.activeElapsed || 0)), cell(draft.pauseCount || 0), cell(draft.sessionNote || ''),
          ]])}<p class="note">Denne økten er fortsatt en kladd og er ikke inkludert i treningshistorikken ovenfor.</p></section>`
        : '';

      const sections = `
        <section><h2>1. Profil</h2>${table(['Navn', 'Klubb'], [[cell(profile.name || 'Ikke registrert'), cell(profile.club || 'Ikke registrert')]])}</section>
        <section><h2>2. Våpenregister</h2>${table(['Våpen', 'Type', 'Merke', 'Kaliber', 'Kategori', 'Totalt antall skudd', 'Skudd siden vedlikehold'], weaponRows)}</section>
        <section><h2>3. Treningshistorikk</h2>${table(['Dato', 'Disiplin', 'Status', 'Våpen', 'Skudd', 'Poeng', 'Tid', 'Serier', 'Notat'], sessionRows)}</section>
        ${draftSection}
        <section><h2>4. Stevneregistreringer</h2>${table(['Dato', 'Disiplin', 'Klasse', 'Våpen', 'Resultat'], competitionRows)}</section>
        <section><h2>5. Manuelle skuddregistreringer</h2>${table(['Dato', 'Våpen', 'Antall skudd'], manualShotRows)}</section>
        <section><h2>6. Vedlikeholdshistorikk</h2>${table(['Dato', 'Våpen', 'Utført arbeid', 'Skuddstand ved service', 'Notat'], maintenanceRows)}</section>`;

      const html = `<!DOCTYPE html><html lang="no"><head><meta charset="utf-8"><title>Komplett eksport – Skytterboka</title><style>
        @page{size:A4 landscape;margin:15mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#202833;font-size:10px;line-height:1.4;margin:0}
        header{border-bottom:4px solid #f59e0b;padding-bottom:12px;margin-bottom:18px}.brand{font-size:25px;font-weight:800;letter-spacing:1px;color:#d97706}h1{font-size:17px;margin:5px 0}h2{font-size:13px;color:#b45309;text-transform:uppercase;border-bottom:1px solid #f2b84b;padding-bottom:5px;margin:20px 0 8px}
        p{margin:6px 0}.empty,.note{color:#687381;font-style:italic}table{width:100%;border-collapse:collapse;margin:8px 0 15px;page-break-inside:auto}thead{display:table-header-group}tr{page-break-inside:avoid;page-break-after:auto}th{background:#27313d;color:#fff;text-align:left;padding:7px 6px;font-size:9px}td{padding:6px;border-bottom:1px solid #d9dee5;vertical-align:top;overflow-wrap:anywhere}tbody tr:nth-child(even){background:#f5f6f8}footer{margin-top:24px;border-top:1px solid #d9dee5;padding-top:8px;color:#7b8490;font-size:9px}
        </style></head><body><header><div class="brand">SKYTTERBOKA</div><h1>KOMPLETT DATAEKSPORT</h1><p>Navn: <strong>${escapeHtml(profile.name || 'Ikke registrert')}</strong> &nbsp; Klubb: <strong>${escapeHtml(profile.club || 'Ikke registrert')}</strong></p><p>Eksportert: ${escapeHtml(new Date().toLocaleString('nb-NO'))}</p></header>${sections}<footer>Skytterboka · Komplett dataeksport · Inneholder registreringer som var lagret på eksporttidspunktet.</footer></body></html>`;

      if (Platform.OS === 'web') {
        const win = window.open('', '_blank');
        if (!win) { showMessage('Popup blokkert', 'Tillat popup-vinduer for å eksportere PDF.'); return; }
        win.document.open(); win.document.write(html); win.document.close();
        win.onload = () => { win.focus(); win.print(); };
        return;
      }
      const result = await Print.printToFileAsync({ html, width: 842, height: 595 });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(result.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
      else showMessage('PDF opprettet', result.uri);
    } catch (error) {
      console.error('Komplett PDF-eksport feilet', error);
      showMessage('Eksportfeil', 'Kunne ikke opprette den komplette PDF-eksporten.');
    }
  }

  function renderSettings() {
    const resetHistoryAction = async () => {
      try {
        await AsyncStorage.multiRemove([SESSION_KEY, NON_SCORING_SESSION_KEY]);
        setSessions([]);
        showMessage('Ferdig', 'Treningshistorikken er nullstilt.');
      } catch {
        showMessage('Feil', 'Kunne ikke nullstille treningshistorikken.');
      }
    };

    const resetAppAction = async () => {
      try {
        await AsyncStorage.multiRemove([SESSION_KEY, NON_SCORING_SESSION_KEY, WEAPON_KEY, DRAFT_KEY, MAINTENANCE_KEY, PROFILE_KEY, COMPETITION_KEY, MANUAL_SHOTS_KEY]);
        setSessions([]);
        setWeapons([]);
        setMaintenanceEntries([]);
        setCompetitions([]);
        setManualShotCounts([]);
        setProfile({ name: '', club: '' });
        setProfileNameInput('');
        setProfileClubInput('');
        setStarted(false);
        setIsRunning(false);
        setStartTimestamp(null);
        setRunStartedAt(null);
        setActiveElapsed(0);
        setElapsed(0);
        setPauseCount(0);
        setSeries(['', '', '', '', '', '']);
        setShotValues(Array(5).fill(''));
        setSessionNote('');
        setNoScoreMode(false);
        setSelectedWeapon('');
        setScreen('profile');
        showMessage('Ferdig', 'Appen er nullstilt. Registrer profilen på nytt for å fortsette.');
      } catch {
        showMessage('Feil', 'Kunne ikke nullstille appen.');
      }
    };

    const resetHistory = () => showConfirm(
      'Er du sikker?',
      'All registrerte data vil gå tapt. Dette sletter poenghistorikken og økter uten poeng.',
      resetHistoryAction,
      'Nullstill historikk'
    );

    const resetApp = () => showConfirm(
      'Er du sikker?',
      'All registrerte data vil gå tapt. Dette sletter historikk, våpen, vedlikehold, profil og pågående økt.',
      resetAppAction,
      'Nullstill alt'
    );

    return (
      <>
        <TouchableOpacity style={styles.backButton} onPress={() => setScreen('home')}><Text style={styles.backButtonText}>‹ Tilbake</Text></TouchableOpacity>
        <Text style={styles.pageTitle}>Innstillinger</Text>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Min profil</Text>
          <Text style={styles.optionText}>{profile.name || 'Navn mangler'}</Text>
          <Text style={styles.muted}>{profile.club || 'Klubb mangler'}</Text>
          <TouchableOpacity style={styles.secondaryButton} onPress={() => {
            setProfileNameInput(profile.name);
            setProfileClubInput(profile.club);
            setEditingProfile(true);
            setScreen('profile');
          }}>
            <Text style={styles.secondaryButtonText}>REDIGER PROFIL</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Om appen</Text>
          <Text style={styles.muted}>Informasjon om Skytterboka og hvem som står bak.</Text>
          <TouchableOpacity style={styles.secondaryButton} onPress={() => setScreen('about')}>
            <Text style={styles.secondaryButtonText}>OM SKYTTERBOKA</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Installer Skytterboka</Text>
          <Text style={styles.muted}>Legg appen på startskjermen for raskere tilgang. På iPhone bruker du Del → Legg til på Hjem-skjerm i Safari. På Android kan du installere via knappen eller nettlesermenyen.</Text>
          <TouchableOpacity style={styles.secondaryButton} onPress={installApp}><Text style={styles.secondaryButtonText}>{installPromptEvent ? 'INSTALLER APP' : 'VIS INSTALLASJONSVEILEDNING'}</Text></TouchableOpacity>
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Eksporter alle registreringer</Text>
          <Text style={styles.muted}>Lag én komplett PDF-rapport med profil, våpen, treningshistorikk, stevner, skuddregistreringer og vedlikehold.</Text>
          <TouchableOpacity style={styles.newButton} onPress={exportAllDataPdf}>
            <Text style={styles.newButtonText}>EKSPORTER ALT (PDF)</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Databehandling</Text>
          <TouchableOpacity style={styles.pauseButton} onPress={resetHistory}><Text style={styles.pauseButtonText}>NULLSTILL POENGHISTORIKK</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.pauseButton, { marginTop: 12 }]} onPress={resetApp}><Text style={styles.pauseButtonText}>NULLSTILL HELE APPEN</Text></TouchableOpacity>
          <Text style={styles.muted}>Du må bekrefte før data slettes. Sletting kan ikke angres.</Text>
        </View>
      </>
    );
  }

  function renderAbout() {
    return (
      <>
        <TouchableOpacity style={styles.backButton} onPress={() => setScreen('settings')}><Text style={styles.backButtonText}>‹ Tilbake til innstillinger</Text></TouchableOpacity>
        <View style={[styles.card, { alignItems: 'center', paddingVertical: 28 }]}>
          <Text style={styles.logo}>SKYTTERBOKA</Text>
          <Text style={[styles.subtitle, { textAlign: 'center', marginTop: 6 }]}>DIN PERSONLIGE TRENINGSLOGG</Text>
          <View style={{ height: 1, alignSelf: 'stretch', backgroundColor: '#394451', marginVertical: 24 }} />
          <Text style={styles.sectionTitle}>Utviklet av</Text>
          <Text style={[styles.menuTitle, { textAlign: 'center', marginTop: 4 }]}>Erik Johansen Kalmoe</Text>
          <Text style={[styles.muted, { textAlign: 'center', lineHeight: 22, marginTop: 18 }]}>Skytterboka er utviklet for å gjøre det enklere å registrere trening, følge egen utvikling og holde oversikt over våpen og vedlikehold.</Text>
          <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Kontakt</Text>
          <TouchableOpacity onPress={() => Linking.openURL('mailto:support.skytterboka@gmail.com')}><Text style={[styles.optionText, { textAlign: 'center', marginTop: 5, color: '#F5A623', textDecorationLine: 'underline' }]}>support.skytterboka@gmail.com</Text></TouchableOpacity>
          <Text style={[styles.muted, { textAlign: 'center', marginTop: 4 }]}>Tilbakemeldinger, spørsmål og forslag er velkomne.</Text>
          <View style={{ height: 1, alignSelf: 'stretch', backgroundColor: '#394451', marginVertical: 24 }} />
          <Text style={styles.sectionTitle}>Visjonen videre</Text>
          <Text style={[styles.muted, { textAlign: 'center', lineHeight: 22, marginTop: 10 }]}>Skytterboka startet med et enkelt mål: å gjøre det enklere for skyttere å holde oversikt over egen trening, resultater og utstyr. Men dette er bare begynnelsen.</Text>
          <Text style={[styles.muted, { textAlign: 'center', lineHeight: 22, marginTop: 10 }]}>Ambisjonen er å videreutvikle Skytterboka til et komplett verktøy for sportsskyttere. Mulige fremtidige satsinger kan være automatisk treffregistrering med kamera og bildeanalyse, mer avansert statistikk og analyse av treffbilder, støtte for flere skytegrener og smartere verktøy for treningsplanlegging.</Text>
          <Text style={[styles.muted, { textAlign: 'center', lineHeight: 22, marginTop: 10 }]}>Appen skal utvikles med utgangspunkt i faktiske behov fra skyttere og tilbakemeldinger fra miljøet. Innspill, forslag og idéer er alltid velkomne.</Text>
          <Text style={[styles.optionText, { textAlign: 'center', marginTop: 16, fontWeight: '700' }]}>Dette er versjon 1.0. Reisen har så vidt begynt!</Text>
          <View style={{ height: 1, alignSelf: 'stretch', backgroundColor: '#394451', marginVertical: 24 }} />
          <Text style={styles.muted}>Versjon 1.0</Text>
          <Text style={[styles.muted, { textAlign: 'center', marginTop: 8 }]}>© 2026 Skytterboka. Alle rettigheter forbeholdt.</Text>
        </View>
      </>
    );
  }

  function renderMaintenance() {
    return (
      <>
        <TouchableOpacity style={styles.backButton} onPress={() => setScreen('home')}><Text style={styles.backButtonText}>‹  Tilbake</Text></TouchableOpacity>
        <Text style={styles.pageTitle}>Vedlikeholdslogg</Text>
        <Text style={styles.muted}>Velg et våpen for å se vedlikeholdshistorikken.</Text>
        {weapons.filter((weapon) => !weapon.isClubWeapon && weapon.id !== 'club-1').map((weapon) => {
          const count = maintenanceEntries.filter((entry) => entry.weaponId === weapon.id).length;
          return (
            <TouchableOpacity key={weapon.id} style={styles.card} onPress={() => { setMaintenanceWeaponId(weapon.id); setScreen('weaponMaintenance'); }}>
              <View style={styles.historyTop}><Text style={styles.menuTitle}>{weapon.name}</Text><Text style={styles.historyScore}>›</Text></View>
              <Text style={styles.muted}>{count} {count === 1 ? 'registrering' : 'registreringer'} · {shotsSinceMaintenance(weapon.id)} skudd siden sist</Text>
            </TouchableOpacity>
          );
        })}
      </>
    );
  }


  async function exportWeaponMaintenancePdf(weaponId: string) {
    const weapon = weapons.find((item) => item.id === weaponId);
    if (!weapon) {
      showMessage('Fant ikke våpenet', 'Gå tilbake og velg våpenet på nytt.');
      return;
    }

    const chronologicalEntries = maintenanceEntries
      .filter((entry) => entry.weaponId === weaponId)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const currentTotalShots = totalForWeapon(weaponId);
    const escapeHtml = (value: unknown) => String(value ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

    const rows = chronologicalEntries.map((entry, index) => {
      const previousServiceStand = index > 0
        ? Number(chronologicalEntries[index - 1].totalShotsAtService) || 0
        : 0;
      const shotsSincePrevious = Math.max(0, (Number(entry.totalShotsAtService) || 0) - previousServiceStand);
      const tasks = (entry.tasks ?? []).join(', ');
      return `<tr>
        <td>${escapeHtml(new Date(entry.date).toLocaleDateString('nb-NO'))}</td>
        <td class="num">${escapeHtml(entry.totalShotsAtService)}</td>
        <td class="num">${shotsSincePrevious}</td>
        <td>${escapeHtml(tasks)}</td>
        <td>${escapeHtml(entry.note || '')}</td>
      </tr>`;
    }).join('');

    const html = `<!DOCTYPE html><html lang="no"><head><meta charset="utf-8" />
      <title>Vedlikeholdslogg – ${escapeHtml(weapon.name)}</title>
      <style>
        @page { size: A4 landscape; margin: 15mm; }
        * { box-sizing: border-box; }
        body { font-family: Arial, Helvetica, sans-serif; color: #202833; font-size: 10pt; }
        header { border-bottom: 3px solid #f59e0b; padding-bottom: 12px; margin-bottom: 18px; }
        .brand { color: #d97706; font-size: 23pt; font-weight: 800; letter-spacing: 1.5px; }
        h1 { font-size: 16pt; margin: 4px 0 12px; }
        .weapon { font-size: 12pt; font-weight: 700; }
        .meta { color: #596575; margin-top: 5px; }
        .stats { display: flex; gap: 16px; margin: 18px 0; }
        .stat { flex: 1; border: 1px solid #d9dee5; border-radius: 6px; padding: 12px; }
        .stat-label { color: #596575; font-size: 8pt; text-transform: uppercase; }
        .stat-value { font-size: 21pt; font-weight: 800; margin-top: 5px; }
        table { width: 100%; border-collapse: collapse; margin-top: 12px; }
        thead { display: table-header-group; }
        tr { page-break-inside: avoid; }
        th { background: #27313d; color: white; text-align: left; padding: 8px 7px; }
        td { border-bottom: 1px solid #d9dee5; padding: 8px 7px; vertical-align: top; }
        tbody tr:nth-child(even) { background: #f7f8fa; }
        .num { text-align: left; font-variant-numeric: tabular-nums; }
        .empty { padding: 18px; background: #f3f4f6; border-radius: 6px; color: #596575; }
        footer { margin-top: 22px; border-top: 1px solid #d9dee5; padding-top: 8px; color: #7b8490; font-size: 8pt; }
        .return-app { display: inline-block; margin: 0 0 16px; padding: 10px 14px; border: 0; border-radius: 6px; background: #27313d; color: #fff; font-size: 14px; font-weight: 700; cursor: pointer; }
        @media print { .return-app { display: none !important; } }
      </style></head><body>
      <button class="return-app" onclick="closeReport()">← Tilbake til Skytterboka</button>
      <script>function closeReport() { if (window.opener && !window.opener.closed) { window.opener.focus(); window.close(); return; } window.close(); setTimeout(function () { if (!window.closed && window.history.length > 1) window.history.back(); }, 150); }</script>
      <header>
        <div class="brand">SKYTTERBOKA</div>
        <h1>VEDLIKEHOLDSLOGG</h1>
        <div class="weapon">${escapeHtml(weapon.name)}</div>
        <div class="meta">${escapeHtml(weapon.type ?? 'Pistol')} · ${escapeHtml(weapon.brand || 'Ukjent merke')} · ${escapeHtml(weapon.caliber || 'Kaliber ikke registrert')}</div>
        <div class="meta">Eier: ${escapeHtml(profile.name || 'Ikke registrert')} · Klubb: ${escapeHtml(profile.club || 'Ikke registrert')}</div>
      </header>
      <div class="stats">
        <div class="stat"><div class="stat-label">Totalt antall skudd</div><div class="stat-value">${currentTotalShots}</div></div>
        <div class="stat"><div class="stat-label">Registrerte vedlikehold</div><div class="stat-value">${chronologicalEntries.length}</div></div>
      </div>
      <h2>Historikk</h2>
      ${chronologicalEntries.length ? `<table><thead><tr>
        <th>Dato utført</th><th>Skuddstand ved vedlikehold</th><th>Skudd siden forrige vedlikehold</th><th>Utført vedlikehold</th><th>Merknad</th>
      </tr></thead><tbody>${rows}</tbody></table>` : '<div class="empty">Ingen vedlikehold er registrert for dette våpenet ennå.</div>'}
      <footer>Skytterboka · Vedlikeholdslogg for ${escapeHtml(weapon.name)} · Eksportert ${new Date().toLocaleString('nb-NO')}</footer>
      </body></html>`;

    try {
      if (Platform.OS === 'web') {
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
          showMessage('Popup blokkert', 'Tillat popup-vinduer for Skytterboka, og prøv eksporten igjen.');
          return;
        }
        printWindow.document.open();
        printWindow.document.write(html);
        printWindow.document.close();
        printWindow.addEventListener('load', () => {
          printWindow.focus();
          printWindow.print();
        }, { once: true });
        return;
      }

      const result = await Print.printToFileAsync({ html, width: 842, height: 595 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(result.uri, {
          mimeType: 'application/pdf',
          dialogTitle: `Vedlikeholdslogg – ${weapon.name}`,
          UTI: 'com.adobe.pdf',
        });
      } else {
        showMessage('PDF opprettet', `PDF-filen er lagret her: ${result.uri}`);
      }
    } catch (error) {
      console.error('Vedlikeholds-PDF feilet', error);
      showMessage('Eksportfeil', 'Kunne ikke opprette vedlikeholdsrapporten som PDF.');
    }
  }

  function renderWeaponMaintenance() {
    const weapon = weapons.find((item) => item.id === maintenanceWeaponId);
    const entries = maintenanceEntries.filter((entry) => entry.weaponId === maintenanceWeaponId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return (
      <>
        <TouchableOpacity style={styles.backButton} onPress={() => setScreen('maintenance')}><Text style={styles.backButtonText}>‹  Vedlikeholdslogg</Text></TouchableOpacity>
        <Text style={styles.pageTitle}>{weapon?.name ?? 'Våpen'}</Text>
        <View style={styles.card}>
          <Text style={styles.label}>TOTALT ANTALL SKUDD</Text>
          <Text style={styles.bigNumber}>{weapon ? totalForWeapon(weapon.id) : 0}</Text>
          <Text style={styles.label}>SIDEN SISTE VEDLIKEHOLD</Text>
          <Text style={styles.maintenanceNumber}>{weapon ? shotsSinceMaintenance(weapon.id) : 0}</Text>
          <TouchableOpacity style={styles.newButton} onPress={() => weapon && openMaintenanceForm(weapon.id)}><Text style={styles.newButtonText}>+ REGISTRER VEDLIKEHOLD</Text></TouchableOpacity>
          <TouchableOpacity style={[styles.pauseButton, { marginTop: 8 }]} onPress={() => weapon && exportWeaponMaintenancePdf(weapon.id)}><Text style={styles.pauseButtonText}>EKSPORTER VEDLIKEHOLDSLOGG (PDF)</Text></TouchableOpacity>
        </View>
        <Text style={styles.sectionTitle}>Tidligere vedlikehold</Text>
        {entries.length === 0 ? <View style={styles.card}><Text style={styles.muted}>Ingen vedlikehold er registrert for dette våpenet ennå.</Text></View> : entries.map((entry) => (
          <View key={entry.id} style={styles.historyCard}>
            <Text style={styles.menuTitle}>{formatDate(entry.date)}</Text>
            <Text style={styles.muted}>Skuddstand ved vedlikehold: {entry.totalShotsAtService}</Text>
            <View style={styles.taskList}>{entry.tasks.map((task) => <Text key={task} style={styles.maintenanceTask}>✓  {task}</Text>)}</View>
            {entry.note ? <Text style={styles.muted}>Notat: {entry.note}</Text> : null}
          </View>
        ))}
      </>
    );
  }

  function renderShotsModal() {
    return <Modal visible={shotsModalVisible} transparent animationType="fade" onRequestClose={() => setShotsModalVisible(false)}><View style={styles.modalBackdrop}><View style={styles.modalCard}>
      <Text style={styles.pageTitle}>Registrer skudd</Text>
      <Text style={styles.muted}>Dette legger skudd til våpenets total, men oppretter ingen treningsøkt.</Text>
      <Text style={styles.label}>VELG VÅPEN</Text>
      {weapons.map((weapon) => <TouchableOpacity key={weapon.id} style={[styles.weaponOption, shotsWeaponId === weapon.id && styles.selectedOption]} onPress={() => setShotsWeaponId(weapon.id)}><Text style={styles.optionText}>{weapon.name}</Text><Text style={styles.optionText}>{shotsWeaponId === weapon.id ? '✓' : '○'}</Text></TouchableOpacity>)}
      <Text style={[styles.label, { marginTop: 12 }]}>ANTALL SKUDD</Text>
      <TextInput style={styles.textInput} value={shotsInput} onChangeText={(v) => setShotsInput(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="Antall skudd" placeholderTextColor="#687381" />
      <TouchableOpacity style={styles.newButton} onPress={registerManualShots}><Text style={styles.newButtonText}>LAGRE SKUDD</Text></TouchableOpacity>
      <TouchableOpacity style={styles.cancelButton} onPress={() => setShotsModalVisible(false)}><Text style={styles.cancelButtonText}>Avbryt</Text></TouchableOpacity>
    </View></View></Modal>;
  }

  function renderQuickModal() {
    return <Modal visible={quickModalVisible} transparent animationType="fade" onRequestClose={() => { setQuickModalVisible(false); setQuickNeedsWeapon(false); }}><View style={styles.modalBackdrop}><View style={styles.modalCard}>
      <Text style={styles.pageTitle}>Hurtigregistrering</Text>
      {!quickNeedsWeapon ? <>
        <Text style={styles.muted}>Dagens dato registreres automatisk. Antall skudd er valgfritt.</Text>
        <Text style={styles.label}>ANTALL SKUDD (VALGFRITT)</Text>
        <TextInput style={styles.textInput} value={quickShotsInput} onChangeText={(v) => setQuickShotsInput(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="La stå tomt hvis du ikke vil registrere skudd" placeholderTextColor="#687381" />
        <TouchableOpacity style={styles.newButton} onPress={() => quickShotsInput.trim() ? setQuickNeedsWeapon(true) : saveQuickRegistration(false)}><Text style={styles.newButtonText}>{quickShotsInput.trim() ? 'FORTSETT' : 'LAGRE TRENINGSDAG'}</Text></TouchableOpacity>
      </> : <>
        <Text style={styles.muted}>{quickShotsInput} skudd registreres. Velg våpenet du brukte.</Text>
        {weapons.map((weapon) => <TouchableOpacity key={weapon.id} style={[styles.weaponOption, quickWeaponId === weapon.id && styles.selectedOption]} onPress={() => setQuickWeaponId(weapon.id)}><Text style={styles.optionText}>{weapon.name}</Text><Text style={styles.optionText}>{quickWeaponId === weapon.id ? '✓' : '○'}</Text></TouchableOpacity>)}
        <TouchableOpacity style={styles.newButton} onPress={() => saveQuickRegistration(true)}><Text style={styles.newButtonText}>LAGRE TRENING</Text></TouchableOpacity>
      </>}
      <TouchableOpacity style={styles.cancelButton} onPress={() => { setQuickModalVisible(false); setQuickNeedsWeapon(false); }}><Text style={styles.cancelButtonText}>Avbryt</Text></TouchableOpacity>
    </View></View></Modal>;
  }

  function renderMaintenanceModal() {
    return (
      <Modal visible={maintenanceModalVisible} transparent animationType="fade" onRequestClose={() => setMaintenanceModalVisible(false)}>
        <View style={styles.modalBackdrop}><View style={styles.modalCard}>
          <Text style={styles.pageTitle}>Registrer vedlikehold</Text>
          <Text style={styles.muted}>Velg hva du har utført:</Text>
          {['Puss', 'Smøring', 'Annet'].map((task) => {
            const checked = maintenanceTasks.includes(task);
            return <TouchableOpacity key={task} style={styles.checkRow} onPress={() => toggleMaintenanceTask(task)}>
              <View style={[styles.checkbox, checked && styles.checkboxChecked]}>{checked ? <Text style={styles.checkboxTick}>✓</Text> : null}</View>
              <Text style={styles.optionText}>{task}</Text>
            </TouchableOpacity>;
          })}
          {maintenanceTasks.includes('Annet') ? <TextInput style={[styles.textInput, styles.noteInput]} value={maintenanceNote} onChangeText={setMaintenanceNote} placeholder="Beskriv hva som ble gjort..." placeholderTextColor="#687381" multiline textAlignVertical="top" /> : null}
          <Text style={styles.muted}>Skuddstand nå: {totalForWeapon(maintenanceWeaponId)} skudd. Ved lagring nullstilles telleren siden siste vedlikehold.</Text>
          <TouchableOpacity style={styles.newButton} onPress={registerMaintenance}><Text style={styles.newButtonText}>LAGRE VEDLIKEHOLD</Text></TouchableOpacity>
          <TouchableOpacity style={styles.cancelButton} onPress={() => setMaintenanceModalVisible(false)}><Text style={styles.cancelButtonText}>Avbryt</Text></TouchableOpacity>
        </View></View>
      </Modal>
    );
  }




  return (

    <SafeAreaView style={styles.container}>

      <StatusBar style="light" />



      <ScrollView

        contentContainerStyle={styles.content}

        keyboardShouldPersistTaps="handled"

      >

        {screen === 'home' && renderHome()}

        {screen === 'new' && renderNewSession()}

        {screen === 'history' && renderHistory()}
        {screen === 'nonScoringHistory' && renderNonScoringHistory()}

        {screen === 'weapons' && renderWeapons()}
        {screen === 'maintenance' && renderMaintenance()}
        {screen === 'weaponMaintenance' && renderWeaponMaintenance()}
        {screen === 'settings' && renderSettings()}
        {screen === 'profile' && renderProfile()}
        {screen === 'about' && renderAbout()}
        {screen === 'competitions' && renderCompetitions()}

      </ScrollView>



      <Modal
        visible={recordCelebrationVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setRecordCelebrationVisible(false)}
      >
        <View style={styles.recordBackdrop}>
          <ConfettiCannon count={140} origin={{ x: 180, y: 0 }} autoStart fadeOut fallSpeed={2800} />
          <View style={styles.recordCard}>
            <Text style={styles.recordTitle}>GRATULERER!</Text>
            <Text style={styles.recordSubtitle}>NY PERSONLIG REKORD</Text>
            <Text style={styles.recordScore}>{recordCelebrationScore.toFixed(1)}</Text>
            <Text style={styles.recordPoints}>POENG</Text>
            <TouchableOpacity style={styles.newButton} onPress={() => setRecordCelebrationVisible(false)}>
              <Text style={styles.newButtonText}>RÅTT! 🎉</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {renderMaintenanceModal()}
      {renderShotsModal()}
      {renderQuickModal()}

      {screen !== 'profile' && <View style={styles.bottomNav}>

        <NavButton

          label="Hjem"

          icon="⌂"

          active={screen === 'home'}

          onPress={() => setScreen('home')}

        />

        {started ? <NavButton label="Pågående" icon="●" active={screen === 'new'} onPress={() => setScreen('new')} /> : <NavButton

          label="Ny økt"

          icon="+"

          active={screen === 'new'}

          onPress={openNewSession}

        />} 

        <NavButton

          label="Historikk"

          icon="◷"

          active={screen === 'history'}

          onPress={() => setScreen('history')}

        />

        <NavButton

          label="Våpen"

          icon="◎"

          active={screen === 'weapons'}

          onPress={() => setScreen('weapons')}

        />

      </View>}

    </SafeAreaView>

  );

}



function NavButton({

  label,

  icon,

  active,

  onPress,

}: {

  label: string;

  icon: string;

  active: boolean;

  onPress: () => void;

}) {

  return (

    <TouchableOpacity

      style={styles.navButton}

      onPress={onPress}

    >

      <Text style={[styles.navIcon, active && styles.activeNav]}>

        {icon}

      </Text>

      <Text style={[styles.navLabel, active && styles.activeNav]}>

        {label}

      </Text>

    </TouchableOpacity>

  );

}



const styles = StyleSheet.create({

  container: {

    flex: 1,

    backgroundColor: '#15191F',

  },

  content: {

    padding: 22,

    paddingTop: 25,

    paddingBottom: 35,

  },

  center: {

    flex: 1,

    alignItems: 'center',

    justifyContent: 'center',

  },

  header: {

    flexDirection: 'row',

    justifyContent: 'space-between',

    alignItems: 'center',

    marginBottom: 42,

  },

  logo: {

    color: '#FFFFFF',

    fontSize: 25,

    fontWeight: '900',

    letterSpacing: 1.5,

  },

  subtitle: {

    color: '#8D98A5',

    fontSize: 10,

    letterSpacing: 2,

    marginTop: 5,

  },

  target: {

    color: '#F59E0B',

    fontSize: 38,

  },

  card: {

    backgroundColor: '#242B34',

    borderRadius: 16,

    padding: 20,

    marginBottom: 16,

  },

  label: {

    color: '#A0A8B3',

    fontSize: 11,

    letterSpacing: 1.5,

    fontWeight: '700',

  },

  emptyTitle: {

    color: '#FFFFFF',

    fontSize: 21,

    fontWeight: '700',

    marginTop: 17,

  },

  muted: {

    color: '#8D98A5',

    fontSize: 12,

    marginTop: 6,

  },

  bigNumber: {

    color: '#F59E0B',

    fontSize: 34,

    fontWeight: '900',

    marginTop: 12,

  },

  newButton: {

    backgroundColor: '#F59E0B',

    borderRadius: 14,

    padding: 17,

    alignItems: 'center',

    marginTop: 17,

    marginBottom: 10,

  },

  newButtonText: {

    color: '#15191F',

    fontWeight: '900',

    fontSize: 14,

    letterSpacing: 1,

  },

  menu: {

    flexDirection: 'row',

    flexWrap: 'wrap',

    marginTop: 18,

    gap: 12,

  },

  menuCard: {

    backgroundColor: '#242B34',

    borderRadius: 15,

    padding: 17,

    width: '48%',

    flexGrow: 1,

    minHeight: 125,

  },

  menuIcon: {

    color: '#F59E0B',

    fontSize: 26,

    marginBottom: 12,

  },

  menuTitle: {

    color: '#FFFFFF',

    fontSize: 15,

    fontWeight: '700',

  },

  pageTitle: {

    color: '#FFFFFF',

    fontSize: 27,

    fontWeight: '800',

    marginBottom: 10,

  },

  fieldValue: {

    color: '#FFFFFF',

    fontSize: 17,

    fontWeight: '700',

    marginTop: 12,

  },

  weaponOption: {

    flexDirection: 'row',

    justifyContent: 'space-between',

    padding: 14,

    borderWidth: 1,

    borderColor: '#3A4653',

    borderRadius: 10,

    marginTop: 10,

  },

  selectedOption: {

    borderColor: '#F59E0B',

    backgroundColor: '#30343A',

  },

  optionText: {

    color: '#FFFFFF',

    fontSize: 14,

    fontWeight: '600',

  },

  timer: {

    color: '#F59E0B',

    fontSize: 42,

    fontWeight: '900',

    textAlign: 'center',

    marginTop: 15,

    fontVariant: ['tabular-nums'],

  },

  pauseButton: {
    backgroundColor: '#3A4653',
    borderRadius: 14,
    padding: 17,
    alignItems: 'center',
    marginTop: 17,
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  pauseButtonText: {
    color: '#FFFFFF',
    fontWeight: '900',
    fontSize: 14,
    letterSpacing: 1,
  },
  successText: {

    color: '#4ADE80',

    textAlign: 'center',

    marginTop: 18,

    fontWeight: '700',

  },

  seriesRow: {

    flexDirection: 'row',

    alignItems: 'center',

    justifyContent: 'space-between',

    borderBottomWidth: 1,

    borderBottomColor: '#38414C',

    paddingVertical: 12,

  },

  seriesLabel: {

    color: '#FFFFFF',

    fontSize: 14,

    fontWeight: '600',

    flex: 1,

  },

  scoreInput: {

    backgroundColor: '#15191F',

    borderWidth: 1,

    borderColor: '#45515F',

    borderRadius: 9,

    color: '#FFFFFF',

    fontSize: 18,

    fontWeight: '700',

    textAlign: 'center',

    width: 90,

    padding: 9,

  },

  seriesShots: {

    color: '#8D98A5',

    fontSize: 11,

    width: 65,

    textAlign: 'right',

  },

  totalRow: {

    flexDirection: 'row',

    justifyContent: 'space-between',

    alignItems: 'center',

    marginTop: 20,

  },

  totalNumber: {

    color: '#F59E0B',

    fontSize: 22,

    fontWeight: '900',

  },

  finishButton: {

    backgroundColor: '#22C55E',

    padding: 18,

    borderRadius: 13,

    alignItems: 'center',

    marginBottom: 25,

  },

  disabledButton: {

    backgroundColor: '#46515D',

    opacity: 0.6,

  },

  finishButtonText: {

    color: '#FFFFFF',

    fontSize: 14,

    fontWeight: '900',

  },

  disciplineTabs: {
    marginTop: 8,
    marginBottom: 16,
    flexGrow: 0,
  },
  disciplineTab: {
    paddingVertical: 10,
    paddingHorizontal: 15,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#3A4653',
    backgroundColor: '#242B34',
    marginRight: 8,
  },
  disciplineTabActive: {
    borderColor: '#F59E0B',
    backgroundColor: '#3A3020',
  },
  disciplineTabText: {
    color: '#A0A8B3',
    fontSize: 12,
    fontWeight: '700',
  },
  disciplineTabTextActive: {
    color: '#F59E0B',
  },
  historyStatsRow: {
    flexDirection: 'row',
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#38414C',
    gap: 24,
  },
  historyStat: {
    flex: 1,
  },
  historyStatNumber: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
    marginTop: 7,
  },
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 10,
    marginTop: 4,
  },
  lineChartWrap: { width: '100%', marginTop: 16 },
  chartLegend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14, marginTop: 6 },
  chartLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  chartLegendText: { color: '#A0A8B3', fontSize: 11, fontWeight: '600' },
  chartColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: '100%',
    minWidth: 0,
  },
  chartScore: {
    color: '#DCE2E8',
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 5,
  },
  chartBarTrack: {
    height: 126,
    width: 18,
    justifyContent: 'flex-end',
    backgroundColor: '#303944',
    borderRadius: 7,
    overflow: 'hidden',
  },
  chartBar: {
    width: '100%',
    backgroundColor: '#F59E0B',
    borderRadius: 7,
  },
  chartDate: {
    color: '#8D98A5',
    fontSize: 9,
    marginTop: 7,
  },

  historyCard: {

    backgroundColor: '#242B34',

    borderRadius: 15,

    padding: 17,

    marginBottom: 13,

  },

  historyTop: {

    flexDirection: 'row',

    justifyContent: 'space-between',

    alignItems: 'center',

  },

  historyScore: {

    color: '#F59E0B',

    fontWeight: '900',

    fontSize: 18,

  },

  seriesSummary: {

    flexDirection: 'row',

    justifyContent: 'space-between',

    marginTop: 16,

    paddingTop: 12,

    borderTopWidth: 1,

    borderTopColor: '#38414C',

  },

  smallSeries: {

    alignItems: 'center',

    gap: 5,

  },

  textInput: {

    backgroundColor: '#15191F',

    borderWidth: 1,

    borderColor: '#45515F',

    borderRadius: 10,

    padding: 14,

    color: '#FFFFFF',

    marginTop: 15,

    fontSize: 15,

  },

  maintenanceCounter: { marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#38414C' },
  maintenanceNumber: { color: '#FFFFFF', fontSize: 27, fontWeight: '900', marginTop: 7, marginBottom: 8 },
  secondaryButton: { borderWidth: 1, borderColor: '#F59E0B', borderRadius: 12, padding: 14, alignItems: 'center', marginTop: 15 },
  secondaryButtonText: { color: '#F59E0B', fontSize: 12, fontWeight: '900', letterSpacing: 0.7 },
  backButton: { marginBottom: 16, paddingVertical: 6 },
  backButtonText: { color: '#F59E0B', fontSize: 15, fontWeight: '700' },
  taskList: { marginTop: 10, gap: 5 },
  maintenanceTask: { color: '#4ADE80', fontSize: 13, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#242B34', borderRadius: 18, padding: 20, maxHeight: '90%' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#38414C' },
  checkbox: { width: 23, height: 23, borderRadius: 6, borderWidth: 1.5, borderColor: '#687381', alignItems: 'center', justifyContent: 'center' },
  checkboxChecked: { backgroundColor: '#F59E0B', borderColor: '#F59E0B' },
  checkboxTick: { color: '#15191F', fontWeight: '900' },
  noteInput: { minHeight: 90, marginBottom: 10 },
  cancelButton: { alignItems: 'center', padding: 12 },
  cancelButtonText: { color: '#A0A8B3', fontWeight: '700' },

  recordBackdrop: { flex: 1, backgroundColor: 'rgba(10,13,18,0.94)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  recordCard: { width: '100%', maxWidth: 360, backgroundColor: '#242B34', borderWidth: 1, borderColor: '#F59E0B', borderRadius: 24, padding: 28, alignItems: 'center', elevation: 12 },
  recordTitle: { color: '#F59E0B', fontSize: 29, fontWeight: '900', letterSpacing: 1, textAlign: 'center' },
  recordSubtitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', letterSpacing: 1.2, textAlign: 'center', marginTop: 8 },
  recordScore: { color: '#F59E0B', fontSize: 58, fontWeight: '900', marginTop: 18, fontVariant: ['tabular-nums'] },
  recordPoints: { color: '#A0A8B3', fontSize: 12, fontWeight: '900', letterSpacing: 2, marginBottom: 22 },

  bottomNav: {

    flexDirection: 'row',

    backgroundColor: '#202630',

    borderTopWidth: 1,

    borderTopColor: '#35404C',

    paddingTop: 10,

    paddingBottom: 8,

  },

  navButton: {

    flex: 1,

    alignItems: 'center',

    justifyContent: 'center',

    gap: 4,

  },

  navIcon: {

    color: '#8D98A5',

    fontSize: 23,

  },

  navLabel: {

    color: '#8D98A5',

    fontSize: 10,

    fontWeight: '600',

  },

  activeNav: {

    color: '#F59E0B',

  },

});
