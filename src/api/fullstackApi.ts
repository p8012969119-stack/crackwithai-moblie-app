import apiClient from './client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { storage } from '../services/storage';
import {
  FullStackTrack,
  HtmlCourse,
  HtmlLesson,
  FullStackProgress,
  PendingLessonCompletion,
} from '../types/fullstack';

const CONFIRMED_PROGRESS_PREFIX = '@cwa_confirmed_progress_';
const PENDING_PROGRESS_PREFIX = '@cwa_pending_progress_';
const LEGACY_PROGRESS_PREFIX = '@cwa_completed_lessons_';
const LEGACY_ARCHIVE_PREFIX = '@cwa_legacy_unscoped_archive_';

const RENDER_COLD_START_TIMEOUT_MS = 45000;

const CANONICAL_SLUG_MAP: Record<string, string> = {
  html: 'html-from-beginner-to-practical',
  'html-from-beginner-to-practical': 'html-from-beginner-to-practical',
  css: 'css-modern-responsive-design',
  'css-modern-responsive-design': 'css-modern-responsive-design',
  javascript: 'javascript-modern-es6',
  js: 'javascript-modern-es6',
  'javascript-modern-es6': 'javascript-modern-es6',
  nodejs: 'nodejs-server-runtime',
  node: 'nodejs-server-runtime',
  'nodejs-server-runtime': 'nodejs-server-runtime',
  express: 'expressjs-backend-framework',
  expressjs: 'expressjs-backend-framework',
  'expressjs-backend-framework': 'expressjs-backend-framework',
  mongodb: 'mongodb-database-mongoose',
  mongo: 'mongodb-database-mongoose',
  'mongodb-database-mongoose': 'mongodb-database-mongoose',
  rest: 'rest-api-architecture',
  restapi: 'rest-api-architecture',
  'rest-api': 'rest-api-architecture',
  'rest-api-architecture': 'rest-api-architecture',
  auth: 'authentication-jwt-security',
  authentication: 'authentication-jwt-security',
  'authentication-jwt-security': 'authentication-jwt-security',
  finalproject: 'fullstack-final-project',
  'final-project': 'fullstack-final-project',
  capstone: 'fullstack-final-project',
  'fullstack-final-project': 'fullstack-final-project',
  prompt: 'prompt-engineering',
  promptengineering: 'prompt-engineering',
  'prompt-engineering': 'prompt-engineering',
  context: 'context-engineering',
  contextengineering: 'context-engineering',
  'context-engineering': 'context-engineering',
  automation: 'ai-automation',
  aiautomation: 'ai-automation',
  'ai-automation': 'ai-automation',
};

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const retryInFlight = new Map<string, Promise<RetryResult>>();

export interface RetryResult {
  syncedCount: number;
  failedCount: number;
  remainingCount: number;
  progress: FullStackProgress | null;
}

export function normalizeCourseSlugKey(courseSlug: string = 'html'): string {
  const lower = (courseSlug || 'html').toLowerCase().trim();
  return CANONICAL_SLUG_MAP[lower] || lower;
}

async function getCurrentUserId(): Promise<string | null> {
  try {
    const user = await storage.getUser();
    const uid = user?._id || user?.id;
    return uid ? String(uid) : null;
  } catch {
    return null;
  }
}

async function getScopedKey(prefix: string, courseSlug: string): Promise<string | null> {
  const uid = await getCurrentUserId();
  if (!uid) return null;
  const canonicalSlug = normalizeCourseSlugKey(courseSlug);
  return `${prefix}${uid}_${canonicalSlug}`;
}

/**
 * Safely preserves legacy unscoped AsyncStorage progress (`@cwa_completed_lessons_<slug>`)
 * in a quarantined archive key without deleting AsyncStorage data, without attributing it
 * to any signed-in user, and without bulk-uploading it to the server.
 */
export async function preserveLegacyUnscopedProgress(courseSlug: string = 'html'): Promise<string[]> {
  const rawSlug = (courseSlug || 'html').toLowerCase().trim();
  const canonicalSlug = normalizeCourseSlugKey(rawSlug);
  const candidates = Array.from(new Set([rawSlug, canonicalSlug]));
  const preservedIds: string[] = [];

  for (const slugVariant of candidates) {
    const legacyKey = `${LEGACY_PROGRESS_PREFIX}${slugVariant}`;
    const archiveKey = `${LEGACY_ARCHIVE_PREFIX}${slugVariant}`;
    try {
      const legacyRaw = await AsyncStorage.getItem(legacyKey);
      if (!legacyRaw) continue;
      const parsed = JSON.parse(legacyRaw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        parsed.forEach((id) => {
          if (id) preservedIds.push(String(id));
        });
        const existingArchive = await AsyncStorage.getItem(archiveKey);
        if (!existingArchive) {
          await AsyncStorage.setItem(
            archiveKey,
            JSON.stringify({
              sourceKey: legacyKey,
              lessonIds: parsed.map(String),
              archivedAt: new Date().toISOString(),
              autoAssigned: false,
            })
          );
        }
      }
    } catch {
      // ignore storage read issues
    }
  }

  return Array.from(new Set(preservedIds));
}

async function readPendingQueue(courseSlug: string): Promise<PendingLessonCompletion[]> {
  const key = await getScopedKey(PENDING_PROGRESS_PREFIX, courseSlug);
  if (!key) return [];
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writePendingQueue(courseSlug: string, items: PendingLessonCompletion[]): Promise<void> {
  const key = await getScopedKey(PENDING_PROGRESS_PREFIX, courseSlug);
  if (!key) return;
  try {
    if (items.length === 0) {
      await AsyncStorage.removeItem(key);
    } else {
      await AsyncStorage.setItem(key, JSON.stringify(items));
    }
  } catch {
    // ignore storage write failures
  }
}

async function readConfirmedProgressSnapshot(courseSlug: string): Promise<FullStackProgress | null> {
  const slug = (courseSlug || 'html').toLowerCase().trim();
  const uid = await getCurrentUserId();
  if (!uid) return null;
  const key = await getScopedKey(CONFIRMED_PROGRESS_PREFIX, slug);
  if (!key) return null;

  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.userId && String(parsed.userId) !== uid) {
      return null;
    }
    if (parsed && Array.isArray(parsed.completedLessonIds)) {
      const pending = await readPendingQueue(slug);
      return {
        courseId: parsed.courseId || slug,
        userId: uid,
        completedLessonIds: parsed.completedLessonIds.map(String),
        completedLessonObjectIds: Array.isArray(parsed.completedLessonObjectIds)
          ? parsed.completedLessonObjectIds.map(String)
          : parsed.completedLessonIds.map(String).filter((id: string) => OBJECT_ID_REGEX.test(id)),
        totalLessons: typeof parsed.totalLessons === 'number' ? parsed.totalLessons : 0,
        completedCount: typeof parsed.completedCount === 'number' ? parsed.completedCount : 0,
        percentage: typeof parsed.percentage === 'number' ? parsed.percentage : 0,
        lastLessonId: parsed.lastLessonId,
        courseCompleted: Boolean(parsed.courseCompleted),
        confirmedAt: parsed.confirmedAt,
        source: 'confirmed_cache',
        pendingLessonIds: pending.map((p) => p.lessonId),
        pendingCount: pending.length,
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function writeConfirmedProgressSnapshot(courseSlug: string, snapshot: FullStackProgress): Promise<void> {
  const uid = await getCurrentUserId();
  const key = await getScopedKey(CONFIRMED_PROGRESS_PREFIX, courseSlug);
  if (!uid || !key) return;
  try {
    await AsyncStorage.setItem(
      key,
      JSON.stringify({
        ...snapshot,
        userId: uid,
        confirmedAt: snapshot.confirmedAt || new Date().toISOString(),
      })
    );
  } catch {
    // ignore storage write failures
  }
}

function getHttpErrorStatus(err: any): number | undefined {
  return err?.status ?? err?.response?.status;
}

function isNonRetryableValidationError(err: any): boolean {
  const status = getHttpErrorStatus(err);
  return status === 400 || status === 404 || status === 422;
}

async function recordPendingCompletion(
  courseSlug: string,
  lessonId: string,
  code?: string,
  err?: any
): Promise<void> {
  const status = getHttpErrorStatus(err);
  if (status === 401) {
    // Never enqueue completions under an expired/invalid session
    return;
  }
  const existing = await readPendingQueue(courseSlug);
  const canonicalSlug = normalizeCourseSlugKey(courseSlug);
  const prev = existing.find((item) => item?.lessonId === lessonId);
  const filtered = existing.filter((item) => item?.lessonId !== lessonId);
  filtered.push({
    lessonId,
    courseSlug: canonicalSlug,
    ...(code !== undefined ? { code } : {}),
    failedAt: new Date().toISOString(),
    attempts: (prev?.attempts || 0) + 1,
    retryable: !isNonRetryableValidationError(err),
    ...(err?.message ? { lastError: String(err.message) } : {}),
  });
  await writePendingQueue(courseSlug, filtered);
}

async function clearPendingCompletion(
  courseSlug: string,
  lessonId: string,
  additionalIds: string[] = []
): Promise<void> {
  const existing = await readPendingQueue(courseSlug);
  if (!existing.length) return;
  const toClear = new Set([lessonId, ...additionalIds].filter(Boolean).map(String));
  const remaining = existing.filter((item) => !toClear.has(String(item?.lessonId)));
  await writePendingQueue(courseSlug, remaining);
}

function normalizeServerProgressPayload(
  slug: string,
  progress: any,
  userId: string | null,
  pending: PendingLessonCompletion[]
): FullStackProgress {
  const serverLessons: string[] = Array.isArray(progress?.completedLessons)
    ? progress.completedLessons.map((id: any) => String(id?._id || id?.id || id))
    : [];
  const objectIds: string[] = Array.isArray(progress?.completedLessonObjectIds)
    ? progress.completedLessonObjectIds.map(String)
    : serverLessons.filter((id) => OBJECT_ID_REGEX.test(id));
  const totalLessons = typeof progress?.totalLessons === 'number' ? progress.totalLessons : 0;
  const completedCount =
    typeof progress?.completedCount === 'number' ? progress.completedCount : objectIds.length;
  const percentage =
    typeof progress?.progressPercentage === 'number'
      ? Math.min(100, Math.max(0, progress.progressPercentage))
      : totalLessons > 0
        ? Math.min(100, Math.round((completedCount / totalLessons) * 100))
        : 0;

  return {
    courseId: progress?.courseId || slug,
    ...(userId ? { userId } : {}),
    completedLessonIds: serverLessons,
    completedLessonObjectIds: objectIds,
    totalLessons,
    completedCount,
    percentage,
    lastLessonId: progress?.lastLessonId || progress?.currentLesson || undefined,
    courseCompleted: Boolean(progress?.courseCompleted || (totalLessons > 0 && completedCount >= totalLessons) || percentage >= 100),
    confirmedAt: new Date().toISOString(),
    source: 'server',
    pendingLessonIds: pending.map((p) => p.lessonId),
    pendingCount: pending.length,
  };
}

export const getConfirmedProgressSnapshot = async (courseSlug: string): Promise<FullStackProgress | null> => {
  return readConfirmedProgressSnapshot(courseSlug);
};

export const getLocalCompletedLessons = async (courseSlug: string): Promise<string[]> => {
  const snapshot = await readConfirmedProgressSnapshot(courseSlug);
  return snapshot?.completedLessonIds || [];
};

export const getPendingCompletions = async (courseSlug: string): Promise<PendingLessonCompletion[]> => {
  return readPendingQueue(courseSlug);
};

const unwrap = (response: any) => {
  if (!response.data?.success) throw new Error(response.data?.message || 'Unable to load course data.');
  return response.data.data;
};

export const fullstackApi = {
  async getTracks(): Promise<FullStackTrack[]> {
    return unwrap(await apiClient.get('/fullstack/tracks', { timeout: RENDER_COLD_START_TIMEOUT_MS })).tracks;
  },

  async getHtmlCourse(): Promise<HtmlCourse> {
    const payload = unwrap(await apiClient.get('/fullstack/html/course', { timeout: RENDER_COLD_START_TIMEOUT_MS }));
    return { ...payload.course, modules: payload.modules || [] };
  },

  async getCourse(courseSlug: string): Promise<HtmlCourse> {
    const slug = (courseSlug || 'html').toLowerCase().trim();
    const payload = unwrap(await apiClient.get(`/fullstack/${slug}/course`, { timeout: RENDER_COLD_START_TIMEOUT_MS }));
    return { ...payload.course, modules: payload.modules || [] };
  },

  async getLesson(lessonId: string, courseSlug: string = 'html'): Promise<HtmlLesson | null> {
    const slug = (courseSlug || 'html').toLowerCase().trim();
    const payload = unwrap(
      await apiClient.get(`/fullstack/${slug}/lessons/${lessonId}`, { timeout: RENDER_COLD_START_TIMEOUT_MS })
    );
    return payload.lesson || payload;
  },

  async getProgress(courseSlug: string = 'html'): Promise<FullStackProgress> {
    const slug = (courseSlug || 'html').toLowerCase().trim();
    const uid = await getCurrentUserId();

    // Preserve any legacy unscoped progress safely without assigning it to the active user
    void preserveLegacyUnscopedProgress(slug);

    if (!uid) {
      return {
        courseId: slug,
        completedLessonIds: [],
        completedLessonObjectIds: [],
        totalLessons: 0,
        completedCount: 0,
        percentage: 0,
        lastLessonId: undefined,
        courseCompleted: false,
        source: 'none',
        pendingLessonIds: [],
        pendingCount: 0,
      };
    }

    try {
      const response = await apiClient.get(`/fullstack/${slug}/progress`, {
        timeout: RENDER_COLD_START_TIMEOUT_MS,
      });
      const progress = unwrap(response);

      // Clear any pending items that the server already confirms as completed
      const existingPending = await readPendingQueue(slug);
      const confirmedSet = new Set<string>(
        [
          ...(Array.isArray(progress.completedLessons) ? progress.completedLessons : []),
          ...(Array.isArray(progress.completedLessonObjectIds) ? progress.completedLessonObjectIds : []),
        ].map((id: any) => String(id?._id || id?.id || id))
      );
      const stillPending = existingPending.filter((item) => !confirmedSet.has(String(item.lessonId)));
      if (stillPending.length !== existingPending.length) {
        await writePendingQueue(slug, stillPending);
      }

      const confirmed = normalizeServerProgressPayload(slug, progress, uid, stillPending);
      await writeConfirmedProgressSnapshot(slug, confirmed);
      return confirmed;
    } catch {
      const cachedConfirmed = await readConfirmedProgressSnapshot(slug);
      if (cachedConfirmed) {
        return cachedConfirmed;
      }
      const pending = await readPendingQueue(slug);
      return {
        courseId: slug,
        userId: uid,
        completedLessonIds: [],
        completedLessonObjectIds: [],
        totalLessons: 0,
        completedCount: 0,
        percentage: 0,
        lastLessonId: undefined,
        courseCompleted: false,
        source: 'none',
        pendingLessonIds: pending.map((p) => p.lessonId),
        pendingCount: pending.length,
      };
    }
  },

  async completeLesson(
    lessonId: string,
    courseSlug: string = 'html',
    code?: string,
    additionalIds: string[] = []
  ): Promise<{
    success: boolean;
    completedLessonIds: string[];
    completedLessonObjectIds: string[];
    percentage: number;
    courseCompleted?: boolean;
    completedCount?: number;
    totalLessons?: number;
  }> {
    const slug = (courseSlug || 'html').toLowerCase().trim();
    const uid = await getCurrentUserId();

    try {
      const response = await apiClient.post(
        `/fullstack/${slug}/progress/complete-lesson`,
        { lessonId, courseSlug: slug, ...(code !== undefined ? { code } : {}) },
        { timeout: RENDER_COLD_START_TIMEOUT_MS }
      );
      const progress = unwrap(response);

      await clearPendingCompletion(slug, lessonId, additionalIds);
      const remainingPending = await readPendingQueue(slug);
      const confirmed = normalizeServerProgressPayload(slug, progress, uid, remainingPending);
      await writeConfirmedProgressSnapshot(slug, confirmed);

      return {
        success: true,
        completedLessonIds: confirmed.completedLessonIds,
        completedLessonObjectIds: confirmed.completedLessonObjectIds || [],
        percentage: confirmed.percentage,
        courseCompleted: Boolean(confirmed.courseCompleted),
        completedCount: confirmed.completedCount,
        totalLessons: confirmed.totalLessons,
      };
    } catch (err: any) {
      await recordPendingCompletion(slug, lessonId, code, err);
      console.warn('[completeLesson] Backend sync failed; saved to pending queue without marking confirmed:', err?.message || 'Unknown error');
      throw err;
    }
  },

  /**
   * Safely retries retryable pending completions for the current authenticated user
   * without bulk-uploading legacy data or creating duplicate completion records.
   */
  async retryPendingCompletions(courseSlug: string = 'html'): Promise<RetryResult> {
    const slug = (courseSlug || 'html').toLowerCase().trim();
    const uid = await getCurrentUserId();
    if (!uid) {
      return { syncedCount: 0, failedCount: 0, remainingCount: 0, progress: null };
    }

    const lockKey = `${uid}:${normalizeCourseSlugKey(slug)}`;
    const active = retryInFlight.get(lockKey);
    if (active) {
      return active;
    }

    const runner = (async (): Promise<RetryResult> => {
      const initialPending = await readPendingQueue(slug);
      if (initialPending.length === 0) {
        return { syncedCount: 0, failedCount: 0, remainingCount: 0, progress: null };
      }

      // 1. Fetch fresh server state first; if unreachable, do not hammer or drop pending queue
      let serverProgress: FullStackProgress;
      try {
        const res = await apiClient.get(`/fullstack/${slug}/progress`, {
          timeout: RENDER_COLD_START_TIMEOUT_MS,
        });
        const raw = unwrap(res);
        serverProgress = normalizeServerProgressPayload(slug, raw, uid, initialPending);
      } catch {
        const currentPending = await readPendingQueue(slug);
        return { syncedCount: 0, failedCount: 0, remainingCount: currentPending.length, progress: null };
      }

      const confirmedIds = new Set<string>([
        ...(serverProgress.completedLessonIds || []),
        ...(serverProgress.completedLessonObjectIds || []),
      ]);

      // Remove items already saved on server (e.g., completed on Web)
      let queue = initialPending.filter((item) => !confirmedIds.has(String(item.lessonId)));
      if (queue.length !== initialPending.length) {
        await writePendingQueue(slug, queue);
      }

      let syncedCount = 0;
      let failedCount = 0;
      let latestProgress: FullStackProgress = serverProgress;

      for (const item of queue) {
        if (item.retryable === false) continue;
        if (confirmedIds.has(String(item.lessonId))) {
          await clearPendingCompletion(slug, item.lessonId);
          continue;
        }

        try {
          const postRes = await apiClient.post(
            `/fullstack/${slug}/progress/complete-lesson`,
            {
              lessonId: item.lessonId,
              courseSlug: slug,
              ...(item.code !== undefined ? { code: item.code } : {}),
            },
            { timeout: RENDER_COLD_START_TIMEOUT_MS }
          );
          const payload = unwrap(postRes);
          syncedCount += 1;
          await clearPendingCompletion(slug, item.lessonId);
          const remainingNow = await readPendingQueue(slug);
          latestProgress = normalizeServerProgressPayload(slug, payload, uid, remainingNow);
          await writeConfirmedProgressSnapshot(slug, latestProgress);
          latestProgress.completedLessonIds.forEach((id) => confirmedIds.add(id));
        } catch (err: any) {
          failedCount += 1;
          await recordPendingCompletion(slug, item.lessonId, item.code, err);
        }
      }

      const finalPending = await readPendingQueue(slug);
      latestProgress = {
        ...latestProgress,
        pendingLessonIds: finalPending.map((p) => p.lessonId),
        pendingCount: finalPending.length,
      };
      await writeConfirmedProgressSnapshot(slug, latestProgress);

      return {
        syncedCount,
        failedCount,
        remainingCount: finalPending.length,
        progress: latestProgress,
      };
    })();

    retryInFlight.set(lockKey, runner);
    try {
      return await runner;
    } finally {
      retryInFlight.delete(lockKey);
    }
  },

  async getCertificate(courseSlug: string = 'html'): Promise<any> {
    const slug = (courseSlug || 'html').toLowerCase().trim();
    return unwrap(await apiClient.get(`/fullstack/${slug}/certificate`, { timeout: RENDER_COLD_START_TIMEOUT_MS }));
  },

  async saveCode(lessonId: string, code: string, title?: string): Promise<boolean> {
    unwrap(
      await apiClient.post(
        '/fullstack/html/save-code',
        { lessonId, code, title: title || 'HTML Practice Code' },
        { timeout: RENDER_COLD_START_TIMEOUT_MS }
      )
    );
    return true;
  },

  async getSavedCode(lessonId: string): Promise<string | null> {
    return unwrap(
      await apiClient.get(`/fullstack/html/saved-code/${lessonId || 'general'}`, {
        timeout: RENDER_COLD_START_TIMEOUT_MS,
      })
    ).code;
  },

  async getFullStackProgress(): Promise<import('../types/fullstack').FullStackCourseProgress> {
    return unwrap(await apiClient.get('/fullstack/course-progress', { timeout: RENDER_COLD_START_TIMEOUT_MS }));
  },

  async getUserSkillsProgress(): Promise<{
    fullstack: { completedCount: number; totalLessons: number; percentage: number };
    promptEngineering: { completedCount: number; totalLessons: number; percentage: number };
    contextEngineering: { completedCount: number; totalLessons: number; percentage: number };
    aiAutomation: { completedCount: number; totalLessons: number; percentage: number };
    overallPercentage: number;
  }> {
    return unwrap(await apiClient.get('/fullstack/user-skills-progress', { timeout: RENDER_COLD_START_TIMEOUT_MS }));
  },

  async getFullStackEligibility(): Promise<import('../types/fullstack').FullStackEligibility> {
    return unwrap(await apiClient.get('/fullstack/eligibility', { timeout: RENDER_COLD_START_TIMEOUT_MS }));
  },

  async generateFullStackCertificate(): Promise<import('../types/fullstack').FullStackCertificateData> {
    const res = await apiClient.post('/fullstack/certificate/generate', undefined, {
      timeout: RENDER_COLD_START_TIMEOUT_MS,
    });
    if (!res.data?.success) {
      const err: any = new Error(res.data?.message || 'Failed to generate Full Stack Certificate');
      err.missingRequirements = res.data?.missingRequirements;
      throw err;
    }
    return res.data.data;
  },

  async getFullStackCertificate(): Promise<import('../types/fullstack').FullStackCertificateData> {
    return unwrap(await apiClient.get('/fullstack/certificate', { timeout: RENDER_COLD_START_TIMEOUT_MS }));
  },
};
