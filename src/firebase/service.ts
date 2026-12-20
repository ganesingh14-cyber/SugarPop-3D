import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './config';
import type { CustomLevelDoc, GameMode, LeaderboardEntry, LevelDefinition, UserProfile } from '../game/types';
import { getTodayDateKey } from '../game/levels';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || 'default';
}

function sanitizeDisplayName(user: User | null, fallback = 'Sugar Player'): string {
  const raw = (user?.displayName || fallback).trim().slice(0, 40);
  return raw || 'Sugar Player';
}

export async function signInWithGoogle(): Promise<User | null> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    if (result.user) {
      await ensureUserProfile(result.user);
    }
    return result.user;
  } catch (err) {
    console.error('Google sign-in error:', err);
    throw err;
  }
}

export async function signOutPlayer(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const uid = user.uid;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const fresh: UserProfile = {
      ownerId: uid,
      displayName: sanitizeDisplayName(user),
      bestScore: 0,
      gamesPlayed: 0,
      wins: 0,
      dailyStreak: 0,
      lastDailyDate: '',
    };
    await setDoc(ref, {
      ...fresh,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return fresh;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function recordMatchResult(params: {
  user: User;
  score: number;
  mode: GameMode;
  levelRef: string;
  maxCombo: number;
  stars: number;
  won?: boolean;
  dateKey?: string;
}): Promise<void> {
  const { user, score, mode, levelRef, maxCombo, stars, won = false, dateKey = '' } = params;
  const uid = user.uid;
  const clampedScore = Math.max(0, Math.min(5000000, Math.round(score)));
  const clampedCombo = Math.max(0, Math.min(999, Math.round(maxCombo)));
  const clampedStars = Math.max(0, Math.min(3, Math.round(stars)));
  const safeName = sanitizeDisplayName(user);
  const safeLevelRef = sanitizeId(levelRef);
  const safeDate = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateKey) ? dateKey : '';

  // 1. Submit to public leaderboard
  const entryId = `${mode}_${uid.slice(0, 12)}_${Date.now()}`;
  try {
    await setDoc(doc(db, 'leaderboard', entryId), {
      ownerId: uid,
      displayName: safeName,
      score: clampedScore,
      mode,
      levelRef: safeLevelRef,
      dateKey: safeDate,
      maxCombo: clampedCombo,
      stars: clampedStars,
      isPublic: true,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `leaderboard/${entryId}`);
  }

  // 2. Update private profile stats
  try {
    const profileRef = doc(db, 'users', uid);
    const snap = await getDoc(profileRef);
    const today = getTodayDateKey();
    if (snap.exists()) {
      const current = snap.data() as UserProfile;
      let nextStreak = current.dailyStreak || 0;
      let nextLastDaily = current.lastDailyDate || '';
      if (mode === 'daily' && won && nextLastDaily !== today) {
        const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        nextStreak = nextLastDaily === yesterday ? nextStreak + 1 : 1;
        nextLastDaily = today;
      }
      await updateDoc(profileRef, {
        displayName: safeName,
        bestScore: Math.max(current.bestScore || 0, clampedScore),
        gamesPlayed: Math.min(1000000, (current.gamesPlayed || 0) + 1),
        wins: Math.min(1000000, (current.wins || 0) + (mode === 'multiplayer' && won ? 1 : 0)),
        dailyStreak: Math.min(10000, nextStreak),
        lastDailyDate: nextLastDaily,
        updatedAt: serverTimestamp(),
      });
    } else {
      await ensureUserProfile(user);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function fetchLeaderboard(
  modeFilter: 'all' | GameMode,
  dateKey?: string,
): Promise<LeaderboardEntry[]> {
  try {
    const colRef = collection(db, 'leaderboard');
    const constraints = [where('isPublic', '==', true)];
    if (modeFilter !== 'all') {
      constraints.push(where('mode', '==', modeFilter));
    }
    if (modeFilter === 'daily' && dateKey) {
      constraints.push(where('dateKey', '==', dateKey));
    }
    const q = query(colRef, ...constraints, orderBy('score', 'desc'), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const createdAtMs =
        data.createdAt && typeof data.createdAt.toMillis === 'function'
          ? data.createdAt.toMillis()
          : Date.now();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ''),
        displayName: String(data.displayName || 'Player'),
        score: Number(data.score || 0),
        mode: (data.mode || 'classic') as GameMode,
        levelRef: String(data.levelRef || ''),
        dateKey: String(data.dateKey || ''),
        maxCombo: Number(data.maxCombo || 0),
        stars: Number(data.stars || 0),
        isPublic: Boolean(data.isPublic),
        createdAtMs,
      };
    });
  } catch (error) {
    // Fallback without orderBy if composite index is still building
    try {
      const colRef = collection(db, 'leaderboard');
      const snap = await getDocs(query(colRef, where('isPublic', '==', true), limit(60)));
      const rows = snap.docs
        .map((d) => {
          const data = d.data();
          const createdAtMs =
            data.createdAt && typeof data.createdAt.toMillis === 'function'
              ? data.createdAt.toMillis()
              : Date.now();
          return {
            id: d.id,
            ownerId: String(data.ownerId || ''),
            displayName: String(data.displayName || 'Player'),
            score: Number(data.score || 0),
            mode: (data.mode || 'classic') as GameMode,
            levelRef: String(data.levelRef || ''),
            dateKey: String(data.dateKey || ''),
            maxCombo: Number(data.maxCombo || 0),
            stars: Number(data.stars || 0),
            isPublic: Boolean(data.isPublic),
            createdAtMs,
          };
        })
        .filter((r) => (modeFilter === 'all' ? true : r.mode === modeFilter))
        .filter((r) => (modeFilter === 'daily' && dateKey ? r.dateKey === dateKey : true))
        .sort((a, b) => b.score - a.score)
        .slice(0, 25);
      return rows;
    } catch (innerError) {
      handleFirestoreError(innerError, OperationType.LIST, 'leaderboard');
    }
    throw error;
  }
}

export async function publishCustomLevel(params: {
  user: User;
  title: string;
  description: string;
  size: number;
  moves: number;
  targetScore: number;
  numColors: number;
  cells: number[];
  isPublic?: boolean;
}): Promise<string> {
  const { user, title, description, size, moves, targetScore, numColors, cells, isPublic = true } = params;
  const safeSize = Math.min(8, Math.max(6, Math.round(size)));
  const safeCells = cells.slice(0, safeSize * safeSize).map((n) => (Number.isInteger(n) && n >= 0 && n <= 8 ? n : 0));
  while (safeCells.length < safeSize * safeSize) safeCells.push(0);

  const safeTitle = title.trim().slice(0, 48);
  if (safeTitle.length < 2) {
    throw new Error('Level title must be at least 2 characters.');
  }

  const levelId = `lvl_${user.uid.slice(0, 10)}_${Date.now()}`;
  try {
    await setDoc(doc(db, 'customLevels', levelId), {
      ownerId: user.uid,
      authorName: sanitizeDisplayName(user),
      title: safeTitle,
      description: description.trim().slice(0, 160),
      size: safeSize,
      moves: Math.min(60, Math.max(5, Math.round(moves))),
      targetScore: Math.min(100000, Math.max(500, Math.round(targetScore))),
      numColors: Math.min(6, Math.max(4, Math.round(numColors))),
      cells: safeCells,
      playsCount: 0,
      isPublic,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return levelId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `customLevels/${levelId}`);
  }
}

export async function fetchPublicCustomLevels(): Promise<CustomLevelDoc[]> {
  try {
    const q = query(collection(db, 'customLevels'), where('isPublic', '==', true), limit(30));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || ''),
          authorName: String(data.authorName || 'Creator'),
          title: String(data.title || 'Custom Board'),
          description: String(data.description || ''),
          size: Number(data.size || 8),
          moves: Number(data.moves || 22),
          targetScore: Number(data.targetScore || 5000),
          numColors: Number(data.numColors || 5),
          cells: Array.isArray(data.cells) ? data.cells.map(Number) : Array(64).fill(0),
          playsCount: Number(data.playsCount || 0),
          isPublic: Boolean(data.isPublic),
          createdAtMs:
            data.createdAt && typeof data.createdAt.toMillis === 'function'
              ? data.createdAt.toMillis()
              : Date.now(),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'customLevels');
  }
}

export async function incrementCustomLevelPlay(levelId: string): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await updateDoc(doc(db, 'customLevels', levelId), {
      playsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-critical telemetry increment
  }
}

export async function removeCustomLevel(levelId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'customLevels', levelId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `customLevels/${levelId}`);
  }
}

export function customLevelDocToDefinition(docItem: CustomLevelDoc): LevelDefinition {
  return {
    id: docItem.id,
    title: docItem.title,
    description: docItem.description || `Created by ${docItem.authorName}`,
    size: docItem.size,
    moves: docItem.moves,
    targetScore: docItem.targetScore,
    numColors: docItem.numColors,
    cells: docItem.cells,
    mode: 'custom',
    authorName: docItem.authorName,
    ownerId: docItem.ownerId,
    playsCount: docItem.playsCount,
  };
}
