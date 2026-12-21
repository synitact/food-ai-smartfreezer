import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import {
  DailyTrackingData,
  PublicUserSummary,
  UserWorkspaceData,
} from "./src/types";

interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  lastLoginAt: string;
}

interface LocalDatabaseFile {
  version: number;
  users: StoredUser[];
  userData: Record<string, UserWorkspaceData>;
}

interface SessionEntry {
  userId: string;
  createdAt: number;
  expiresAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), "data");
const DB_FILE = path.resolve(DATA_DIR, "fitai-local-db.json");
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

// In-memory cache & serialized write queue to prevent concurrent file corruption
let dbCache: LocalDatabaseFile | null = null;
let writeQueue: Promise<void> = Promise.resolve();
const sessions = new Map<string, SessionEntry>();

export function createEmptyTracking(): DailyTrackingData {
  return {
    completedMealIds: [],
    mealNotes: {},
    alternativeToggled: {},
    alternativeMeals: {},
    weeklyStreak: 0,
    lastStreakDay: undefined,
    lastReport: null,
  };
}

export function createEmptyWorkspace(): UserWorkspaceData {
  return {
    profile: null,
    mealPlan: null,
    pantryMeta: {},
    shoppingItems: [],
    tracking: createEmptyTracking(),
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeEmail(email: string): string {
  return (email || "").trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function hashPassword(password: string, existingSalt?: string): { salt: string; hash: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function ensureSafeDbPath(): void {
  if (!DB_FILE.startsWith(DATA_DIR + path.sep)) {
    throw new Error("Geçersiz veritabanı dosya yolu.");
  }
}

async function readDbFromDisk(): Promise<LocalDatabaseFile> {
  ensureSafeDbPath();
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(DB_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<LocalDatabaseFile>;
    return {
      version: 1,
      users: Array.isArray(parsed.users) ? parsed.users : [],
      userData: parsed.userData && typeof parsed.userData === "object" ? parsed.userData : {},
    };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      const empty: LocalDatabaseFile = { version: 1, users: [], userData: {} };
      await writeDbAtomic(empty);
      return empty;
    }
    throw err;
  }
}

async function writeDbAtomic(db: LocalDatabaseFile): Promise<void> {
  ensureSafeDbPath();
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmpFile = path.resolve(
    DATA_DIR,
    `.fitai-local-db.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`
  );
  if (!tmpFile.startsWith(DATA_DIR + path.sep)) {
    throw new Error("Geçersiz geçici dosya yolu.");
  }
  await fs.writeFile(tmpFile, JSON.stringify(db, null, 2), "utf8");
  await fs.rename(tmpFile, DB_FILE);
}

async function getDb(): Promise<LocalDatabaseFile> {
  if (!dbCache) {
    dbCache = await readDbFromDisk();
  }
  return dbCache;
}

function persistDb(): Promise<void> {
  writeQueue = writeQueue
    .catch(() => undefined)
    .then(async () => {
      if (dbCache) {
        await writeDbAtomic(dbCache);
      }
    });
  return writeQueue;
}

function toPublicSummary(user: StoredUser): PublicUserSummary {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export function createSession(userId: string): string {
  const token = crypto.randomBytes(32).toString("hex");
  const now = Date.now();
  sessions.set(token, {
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  });
  return token;
}

export function revokeSession(token: string): void {
  sessions.delete(token);
}

export function getUserIdFromToken(token?: string | null): string | null {
  if (!token) return null;
  const entry = sessions.get(token);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return entry.userId;
}

export async function listPublicUsers(): Promise<PublicUserSummary[]> {
  const db = await getDb();
  return [...db.users]
    .sort((a, b) => (b.lastLoginAt || b.createdAt).localeCompare(a.lastLoginAt || a.createdAt))
    .map(toPublicSummary);
}

export async function getPublicUserById(userId: string): Promise<PublicUserSummary | null> {
  const db = await getDb();
  const user = db.users.find((u) => u.id === userId);
  return user ? toPublicSummary(user) : null;
}

export async function registerUser(
  name: string,
  email: string,
  password: string
): Promise<{ user: PublicUserSummary; token: string; data: UserWorkspaceData }> {
  const cleanName = (name || "").trim();
  const cleanEmail = normalizeEmail(email);

  if (!cleanName || cleanName.length < 2) {
    throw new Error("Ad soyad en az 2 karakter olmalıdır.");
  }
  if (!isValidEmail(cleanEmail)) {
    throw new Error("Geçerli bir e-posta adresi girin.");
  }
  if (!password || password.length < 6) {
    throw new Error("Şifre en az 6 karakter olmalıdır.");
  }

  const db = await getDb();
  if (db.users.some((u) => u.email === cleanEmail)) {
    throw new Error("Bu e-posta adresi ile kayıtlı bir hesap zaten var.");
  }

  const { salt, hash } = hashPassword(password);
  const now = new Date().toISOString();
  const userId = `usr_${crypto.randomBytes(10).toString("hex")}`;

  const stored: StoredUser = {
    id: userId,
    name: cleanName,
    email: cleanEmail,
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: now,
    lastLoginAt: now,
  };

  const workspace = createEmptyWorkspace();
  db.users.push(stored);
  db.userData[userId] = workspace;
  await persistDb();

  const token = createSession(userId);
  return { user: toPublicSummary(stored), token, data: workspace };
}

export async function authenticateUser(
  email: string,
  password: string
): Promise<{ user: PublicUserSummary; token: string; data: UserWorkspaceData }> {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail || !password) {
    throw new Error("E-posta ve şifre gereklidir.");
  }

  const db = await getDb();
  const user = db.users.find((u) => u.email === cleanEmail);
  if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
    throw new Error("E-posta veya şifre hatalı.");
  }

  user.lastLoginAt = new Date().toISOString();
  if (!db.userData[user.id]) {
    db.userData[user.id] = createEmptyWorkspace();
  }
  await persistDb();

  const token = createSession(user.id);
  return {
    user: toPublicSummary(user),
    token,
    data: db.userData[user.id],
  };
}

export async function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  if (!currentPassword || !newPassword) {
    throw new Error("Mevcut şifre ve yeni şifre gereklidir.");
  }
  if (newPassword.length < 6) {
    throw new Error("Yeni şifre en az 6 karakter olmalıdır.");
  }
  if (currentPassword === newPassword) {
    throw new Error("Yeni şifre mevcut şifreden farklı olmalıdır.");
  }

  const db = await getDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    throw new Error("Kullanıcı hesabı bulunamadı.");
  }
  if (!verifyPassword(currentPassword, user.passwordSalt, user.passwordHash)) {
    throw new Error("Mevcut şifre hatalı.");
  }

  const { salt, hash } = hashPassword(newPassword);
  user.passwordSalt = salt;
  user.passwordHash = hash;
  await persistDb();
}

export async function getUserWorkspace(userId: string): Promise<UserWorkspaceData> {
  const db = await getDb();
  if (!db.userData[userId]) {
    db.userData[userId] = createEmptyWorkspace();
    await persistDb();
  }
  return db.userData[userId];
}

export async function saveUserWorkspace(
  userId: string,
  patch: Partial<UserWorkspaceData>
): Promise<UserWorkspaceData> {
  const db = await getDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    throw new Error("Kullanıcı hesabı bulunamadı.");
  }

  const current = db.userData[userId] || createEmptyWorkspace();
  const next: UserWorkspaceData = {
    profile: patch.profile !== undefined ? patch.profile : current.profile,
    mealPlan: patch.mealPlan !== undefined ? patch.mealPlan : current.mealPlan,
    pantryMeta:
      patch.pantryMeta && typeof patch.pantryMeta === "object"
        ? patch.pantryMeta
        : current.pantryMeta,
    shoppingItems: Array.isArray(patch.shoppingItems)
      ? patch.shoppingItems
      : current.shoppingItems,
    tracking:
      patch.tracking && typeof patch.tracking === "object"
        ? {
            completedMealIds: Array.isArray(patch.tracking.completedMealIds)
              ? patch.tracking.completedMealIds
              : current.tracking.completedMealIds,
            mealNotes:
              patch.tracking.mealNotes && typeof patch.tracking.mealNotes === "object"
                ? patch.tracking.mealNotes
                : current.tracking.mealNotes,
            alternativeToggled:
              patch.tracking.alternativeToggled &&
              typeof patch.tracking.alternativeToggled === "object"
                ? patch.tracking.alternativeToggled
                : current.tracking.alternativeToggled,
            alternativeMeals:
              patch.tracking.alternativeMeals &&
              typeof patch.tracking.alternativeMeals === "object"
                ? patch.tracking.alternativeMeals
                : current.tracking.alternativeMeals,
            weeklyStreak:
              typeof patch.tracking.weeklyStreak === "number"
                ? patch.tracking.weeklyStreak
                : current.tracking.weeklyStreak,
            lastStreakDay:
              patch.tracking.lastStreakDay !== undefined
                ? patch.tracking.lastStreakDay
                : current.tracking.lastStreakDay,
            lastReport:
              patch.tracking.lastReport !== undefined
                ? patch.tracking.lastReport
                : current.tracking.lastReport,
          }
        : current.tracking,
    updatedAt: new Date().toISOString(),
  };

  // Keep user's display name in sync when profile name is updated
  if (next.profile?.name && next.profile.name.trim().length >= 2) {
    user.name = next.profile.name.trim();
  }

  db.userData[userId] = next;
  await persistDb();
  return next;
}
