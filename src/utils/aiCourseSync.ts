import { fullstackApi } from '../api/fullstackApi';
import { Certificate } from '../types';
import { FullStackProgress, HtmlCourse } from '../types/fullstack';
import { resolveCanonicalStageLesson } from './courseNormalization';

export type AiTrackSlug = 'prompt-engineering' | 'context-engineering' | 'ai-automation';

export interface MappedCourseProgressResult {
  verified: boolean;
  stageIds: number[];
  completedCount: number | null;
  error: string | null;
}

export interface StageCompletionLookupResult {
  status: 'completed' | 'incomplete' | 'unknown';
  resolved: { lessonId: string; slug?: string } | null;
  error: string | null;
}

/**
 * Fetches the verified backend certificate for an AI specialization course using the
 * canonical fullstack certificate endpoint. Never manufactures placeholder certificates.
 */
export async function fetchCanonicalCertificate(
  courseSlug: AiTrackSlug,
  defaultCourseTitle: string,
  fallbackRecipientName?: string
): Promise<Certificate> {
  const courseCert = await fullstackApi.getCertificate(courseSlug);
  const verificationId = String(courseCert?.verificationId || courseCert?.id || '').trim();
  if (!courseCert || !verificationId) {
    throw new Error('Could not verify certificate details from the server. Please retry.');
  }

  return {
    _id: String(courseCert.id || verificationId),
    user: '',
    course: courseSlug,
    certificateId: verificationId,
    certificateNumber: verificationId,
    verificationCode: verificationId,
    recipientName: courseCert.studentName || fallbackRecipientName || 'CrackWithAI Learner',
    userName: courseCert.studentName || fallbackRecipientName || 'CrackWithAI Learner',
    courseName: courseCert.courseTitle || defaultCourseTitle,
    issueDate: courseCert.completedDate || new Date().toISOString(),
    issuedAt: courseCert.completedDate || new Date().toISOString(),
    percentage: 100,
    status: 'active',
  };
}

/**
 * Maps server-confirmed progress to ordered 1-based stage numbers strictly using canonical
 * backend course lessons. Refuses sequential guessing when course structure is unavailable.
 */
export function mapServerCourseProgressToStageIds(
  course: HtmlCourse | null | undefined,
  backendProgress: FullStackProgress,
  maxStages: number
): MappedCourseProgressResult {
  if (backendProgress.source !== 'server') {
    return {
      verified: false,
      stageIds: [],
      completedCount: null,
      error: 'Unable to load server-confirmed progress. Pull down or tap Retry.',
    };
  }

  const orderedLessons = (course?.modules || [])
    .slice()
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .flatMap((m) => (m.lessons || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0)));

  if (orderedLessons.length === 0) {
    return {
      verified: false,
      stageIds: [],
      completedCount: typeof backendProgress.completedCount === 'number' ? backendProgress.completedCount : null,
      error: 'Canonical course curriculum is unavailable. Lesson completion status cannot be verified — tap Retry.',
    };
  }

  const idSet = new Set<string>(
    [
      ...(Array.isArray(backendProgress.completedLessonIds) ? backendProgress.completedLessonIds : []),
      ...(Array.isArray(backendProgress.completedLessonObjectIds) ? backendProgress.completedLessonObjectIds : []),
    ].map((id) => String(id))
  );

  const matchedIds: number[] = [];
  orderedLessons.forEach((lesson, idx) => {
    const done =
      Boolean(lesson.completed) ||
      Boolean(lesson._id && idSet.has(String(lesson._id))) ||
      Boolean(lesson.slug && idSet.has(String(lesson.slug)));
    const stageNum = idx + 1;
    if (done && stageNum >= 1 && stageNum <= maxStages && !matchedIds.includes(stageNum)) {
      matchedIds.push(stageNum);
    }
  });

  return {
    verified: true,
    stageIds: matchedIds,
    completedCount: matchedIds.length,
    error: null,
  };
}

/**
 * Determines completion state for an individual stage strictly from canonical course lessons
 * and server progress without falling back to `stageId <= completedCount`.
 */
export function resolveStageCompletionStatus(
  course: HtmlCourse | null | undefined,
  backendProgress: FullStackProgress,
  stageId: number
): StageCompletionLookupResult {
  const resolved = resolveCanonicalStageLesson(course, stageId);
  if (!resolved) {
    return {
      status: 'unknown',
      resolved: null,
      error: 'Could not load canonical lesson details from the server. Tap Retry before saving.',
    };
  }

  if (backendProgress.source !== 'server') {
    return {
      status: 'unknown',
      resolved,
      error: 'Could not reach the server to verify this lesson. Tap Retry when online.',
    };
  }

  const idSet = new Set<string>(
    [
      ...(Array.isArray(backendProgress.completedLessonIds) ? backendProgress.completedLessonIds : []),
      ...(Array.isArray(backendProgress.completedLessonObjectIds) ? backendProgress.completedLessonObjectIds : []),
    ].map((id) => String(id))
  );

  const doneOnServer = Boolean(
    idSet.has(resolved.lessonId) ||
      (resolved.slug && idSet.has(resolved.slug))
  );

  return {
    status: doneOnServer ? 'completed' : 'incomplete',
    resolved,
    error: null,
  };
}

