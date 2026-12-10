import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  SafeAreaView,
  StatusBar,
  Platform,
  Modal,
  Alert
} from 'react-native';
import { WebView } from 'react-native-webview';
import Clipboard from '@react-native-clipboard/clipboard';
import { useNavigation, useRoute } from '@react-navigation/native';
import { fullstackApi, getLocalCompletedLessons, getPendingCompletions } from '../../api/fullstackApi';
import { HtmlCourse, HtmlLesson } from '../../types/fullstack';
import { getFallbackLessonById, FULLSTACK_TRACKS } from '../../data/fullstackHtmlData';
import { getFastCourse, getCachedCourse, normalizeCourse, cacheCourseData } from '../../utils/courseNormalization';
import {
  validateHtml,
  validateCode,
  verifyPracticeTask,
  verifyPromptTask,
  getLessonSolution,
  HtmlValidationResult,
  PracticeVerificationResult,
  PromptEvaluationResult
} from '../../utils/htmlValidator';
import { aiApi } from '../../api/aiApi';
import { Icon } from '../../components/Icon';
import { COLORS } from '../../constants/theme';
import { CourseCompletionStreakModal } from '../../components/learning/CourseCompletionStreakModal';

// Omit invalid font strings on Android to prevent system cursive theme fallback
const FONT_FAMILY = Platform.OS === 'android' ? undefined : 'System';
const FONT_FAMILY_MEDIUM = Platform.OS === 'android' ? undefined : 'System';

// Self-closing / void elements in HTML
const VOID_OR_SELF_CLOSING_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr', '!doctype'
]);

// Quick HTML Elements for the toolbar
const QUICK_ELEMENTS = [
  { label: '<h1>', snippet: '<h1>Heading</h1>' },
  { label: '<p>', snippet: '<p>Paragraph text</p>' },
  { label: '<a>', snippet: '<a href="#">Link</a>' },
  { label: '<img>', snippet: '<img src="https://picsum.photos/200" alt="Image" />' },
  { label: '<button>', snippet: '<button>Click Me</button>' },
  { label: '<ul>', snippet: '<ul>\n  <li>Item 1</li>\n  <li>Item 2</li>\n</ul>' },
  { label: '<li>', snippet: '<li>List item</li>' },
  { label: '<div>', snippet: '<div>\n  <p>Content</p>\n</div>' },
  { label: '<form>', snippet: '<form>\n  <input type="text" placeholder="Name" />\n  <button type="submit">Submit</button>\n</form>' },
  { label: '<input>', snippet: '<input type="text" placeholder="Enter text" />' },
  { label: '<table>', snippet: '<table border="1">\n  <tr>\n    <th>Name</th>\n    <th>Role</th>\n  </tr>\n  <tr>\n    <td>Alex</td>\n    <td>Developer</td>\n  </tr>\n</table>' }
];

// Quick Prompt Tags for Prompt Engineering toolbar
const QUICK_PROMPT_ELEMENTS = [
  { label: '[Role]', snippet: '[ROLE] Act as a Senior AI & Software Specialist.\n' },
  { label: '[Task]', snippet: '[TASK] Clearly define your goal or transformation.\n' },
  { label: '[Context]', snippet: '[CONTEXT] Target audience and background info.\n' },
  { label: '[Constraint]', snippet: '[CONSTRAINT] Concise response. Bullet points only.\n' },
  { label: '[Format: JSON]', snippet: '[FORMAT] Return response formatted as JSON object.' },
  { label: '[Format: Table]', snippet: '[FORMAT] Return response as Markdown table.' }
];

/**
 * Auto-closes HTML tags when typing '>'
 * Example: user types '<p' then '>' -> inserts '</p>' so it becomes '<p></p>'
 */
export const autoCloseHtmlTag = (
  newText: string,
  oldText: string
): { updatedText: string; cursorOffset: number | null } => {
  if (newText.length !== oldText.length + 1) {
    return { updatedText: newText, cursorOffset: null };
  }

  let diffIndex = -1;
  for (let i = 0; i < newText.length; i++) {
    if (newText[i] !== oldText[i]) {
      diffIndex = i;
      break;
    }
  }

  if (diffIndex === -1 || newText[diffIndex] !== '>') {
    return { updatedText: newText, cursorOffset: null };
  }

  const textBefore = newText.slice(0, diffIndex + 1);
  const textAfter = newText.slice(diffIndex + 1);

  const tagMatch = textBefore.match(/<([a-zA-Z][a-zA-Z0-9\-]*)(?:\s+[^<>]*)?>$/);
  if (!tagMatch) {
    return { updatedText: newText, cursorOffset: null };
  }

  const tagName = tagMatch[1].toLowerCase();

  if (VOID_OR_SELF_CLOSING_TAGS.has(tagName) || textBefore.endsWith('/>')) {
    return { updatedText: newText, cursorOffset: null };
  }

  const closingTag = `</${tagName}>`;

  if (textAfter.startsWith(closingTag)) {
    return { updatedText: newText, cursorOffset: null };
  }

  const updatedText = textBefore + closingTag + textAfter;
  const cursorOffset = diffIndex + 1;

  return { updatedText, cursorOffset };
};

// Course Vibrant Color Schemes
const getTechTheme = (tech: string) => {
  switch (tech.toLowerCase()) {
    case 'css':
      return {
        primary: '#2563EB',
        primaryDark: '#1D4ED8',
        bg: '#F8FAFC',
        pillBg: '#EFF6FF',
        pillText: '#1D4ED8',
        accentBg: '#DBEAFE',
        cardBorder: '#CBD5E1'
      };
    case 'javascript':
    case 'js':
      return {
        primary: '#D97706',
        primaryDark: '#B45309',
        bg: '#F8FAFC',
        pillBg: '#FEF3C7',
        pillText: '#92400E',
        accentBg: '#FDE68A',
        cardBorder: '#FCD34D'
      };
    case 'node':
    case 'nodejs':
      return {
        primary: '#059669',
        primaryDark: '#047857',
        bg: '#F8FAFC',
        pillBg: '#DCFCE7',
        pillText: '#065F46',
        accentBg: '#A7F3D0',
        cardBorder: '#6EE7B7'
      };
    case 'prompt':
    case 'prompt-engineering':
      return {
        primary: '#7C3AED',
        primaryDark: '#6D28D9',
        bg: '#F8FAFC',
        pillBg: '#F3E8FF',
        pillText: '#6D28D9',
        accentBg: '#DDD6FE',
        cardBorder: '#C4B5FD'
      };
    case 'html':
    default:
      return {
        primary: '#5653FE',
        primaryDark: '#433EFE',
        bg: '#F8FAFC',
        pillBg: '#EEEDFF',
        pillText: '#433EFE',
        accentBg: '#C7C5FF',
        cardBorder: '#C7D2FE'
      };
  }
};

// Helper to wrap HTML with clean responsive styling for live browser simulation
const buildPreviewHtml = (rawHtml: string) => {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      padding: 14px;
      margin: 0;
      color: #0F172A;
      background-color: #FFFFFF;
      line-height: 1.5;
    }
    h1, h2, h3, h4, h5, h6 { color: #1E293B; margin-top: 10px; margin-bottom: 6px; font-weight: 700; }
    h1 { font-size: 22px; border-bottom: 1px solid #E2E8F0; padding-bottom: 4px; }
    h2 { font-size: 18px; }
    h3 { font-size: 15px; }
    p { margin-top: 0; margin-bottom: 10px; font-size: 14px; color: #334155; }
    ul, ol { margin: 6px 0 10px 20px; padding: 0; }
    li { margin-bottom: 4px; font-size: 14px; color: #334155; }
    a { color: #5653FE; text-decoration: underline; }
    img { max-width: 100%; height: auto; border-radius: 6px; border: 1px solid #E2E8F0; }
    table { border-collapse: collapse; width: 100%; margin: 10px 0; font-size: 13px; }
    th, td { border: 1px solid #CBD5E1; padding: 6px 8px; text-align: left; }
    th { background-color: #F1F5F9; color: #0F172A; font-weight: 700; }
    form { background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 12px; margin: 10px 0; }
    label { display: block; font-weight: 600; margin-top: 6px; margin-bottom: 4px; font-size: 12px; color: #1E293B; }
    input, select, textarea {
      width: 100%;
      font-family: inherit;
      font-size: 13px;
      padding: 7px 9px;
      border: 1px solid #CBD5E1;
      border-radius: 6px;
      margin-bottom: 6px;
      background-color: #FFFFFF;
      box-sizing: border-box;
    }
    input[type="submit"], button {
      background-color: #5653FE;
      color: #FFFFFF;
      border: none;
      padding: 8px 14px;
      border-radius: 6px;
      font-weight: 700;
      font-size: 13px;
      cursor: pointer;
      margin-top: 6px;
      width: auto;
    }
  </style>
</head>
<body>
  ${rawHtml || '<p style="color: #94A3B8; font-style: italic;">(Output is empty. Write your HTML code in the editor.)</p>'}
</body>
</html>`;
};

const resolveLessonId = (l: HtmlLesson | null, fallbackId?: string): string => {
  if (!l) return fallbackId || '';
  if (l._id && /^[0-9a-fA-F]{24}$/.test(l._id)) return l._id;
  return l.slug || l.id || l._id || fallbackId || '';
};

export const HtmlLessonScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { lessonId, lessonSlug, selectedTech } = route.params || {};

  const activeTech = (selectedTech || 'html').toLowerCase();
  const theme = useMemo(() => getTechTheme(activeTech), [activeTech]);

  const targetId = lessonId || lessonSlug || '';

  const [currentId, setCurrentId] = useState<string>(targetId);
  const [activeCourse, setActiveCourse] = useState<HtmlCourse | null>(null);
  const [lesson, setLesson] = useState<HtmlLesson | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isCompleted, setIsCompleted] = useState<boolean>(false);
  const [isPendingSync, setIsPendingSync] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  // Practice States
  const [userCode, setUserCode] = useState<string>(''); // Empty practice editor
  const [cursorSelection, setCursorSelection] = useState<{ start: number; end: number } | undefined>(undefined);
  const [showLivePreview, setShowLivePreview] = useState<boolean>(false);
  const [showReferenceModal, setShowReferenceModal] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [aiSolving, setAiSolving] = useState<boolean>(false);
  
  // Validation and Error Checking States
  const [validationResult, setValidationResult] = useState<HtmlValidationResult | null>(null);
  const [taskResult, setTaskResult] = useState<PracticeVerificationResult | null>(null);
  const [promptEvalResult, setPromptEvalResult] = useState<PromptEvaluationResult | null>(null);
  const [showErrorCard, setShowErrorCard] = useState<boolean>(false);
  const [submissionFeedback, setSubmissionFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [showStreakModal, setShowStreakModal] = useState<boolean>(false);
  const [streakCount, setStreakCount] = useState<number>(1);

  const fetchStreakCount = useCallback(async () => {
    try {
      const res = await fullstackApi.getFullStackProgress();
      if (res?.modules) {
        const done = res.modules.filter(
          m => Boolean(m.isCompleted || (m.totalLessons > 0 && m.completedLessons >= m.totalLessons))
        ).length;
        setStreakCount(Math.max(1, done));
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    fetchStreakCount();
  }, [fetchStreakCount]);

  useEffect(() => {
    let mounted = true;
    setActiveCourse(null);
    const fetchCourse = activeTech === 'html' ? fullstackApi.getHtmlCourse() : fullstackApi.getCourse(activeTech);
    fetchCourse
      .then((courseData) => {
        if (mounted && courseData && courseData.modules && courseData.modules.length > 0) {
          const normalized = normalizeCourse(courseData);
          setActiveCourse(normalized);
          cacheCourseData(activeTech, normalized);
          const first = normalized.modules.flatMap((m) => m.lessons || [])[0];
          if (!currentId && first) {
            const firstTarget = first._id || first.id || first.slug || '';
            if (firstTarget) {
              setCurrentId(firstTarget);
            }
          }
        }
      })
      .catch(async () => {
        if (!mounted) return;
        const cached = await getCachedCourse(activeTech);
        if (mounted) {
          setActiveCourse(cached || getFastCourse(activeTech));
        }
      });
    return () => {
      mounted = false;
    };
  }, [activeTech]);

  const scrollViewRef = useRef<ScrollView>(null);

  const loadLesson = useCallback(async (id: string) => {
    const requestedId = id || (activeTech === 'html' ? 'introduction-to-html' : '');
    if (!requestedId) {
      setLoading(false);
      setLoadError('Lesson identifier is missing.');
      return;
    }

    setLoading(true);
    setLoadError(null);
    setIsCompleted(false);
    setIsPendingSync(false);

    try {
      const [lessonResult, progressResult, pendingList, confirmedLocal, cachedCourse] = await Promise.all([
        fullstackApi.getLesson(requestedId, activeTech).catch((err) => {
          console.warn('[HtmlLessonScreen] Failed to fetch lesson from server:', err?.message || err);
          return null;
        }),
        fullstackApi.getProgress(activeTech).catch(() => null),
        getPendingCompletions(activeTech).catch(() => []),
        getLocalCompletedLessons(activeTech).catch(() => []),
        getCachedCourse(activeTech).catch(() => null),
      ]);

      const cachedCourseLesson = cachedCourse?.modules
        ?.flatMap((m) => m.lessons || [])
        .find((l) => l._id === requestedId || l.id === requestedId || l.slug === requestedId) || null;
      const staticFallback = activeTech === 'html' ? getFallbackLessonById(requestedId) || null : null;

      const resolved = lessonResult || cachedCourseLesson || staticFallback;
      if (!resolved) {
        setLesson(null);
        setLoadError('Unable to load lesson from the server. Please check your connection and retry.');
        return;
      }

      setLesson(resolved);
      setUserCode('');

      const resolvedId = resolved._id || resolved.id || resolved.slug || requestedId;
      const candidateIds = [resolved._id, resolved.id, resolved.slug, resolvedId, requestedId].filter(Boolean) as string[];
      const completedIds: string[] = progressResult
        ? progressResult.completedLessonIds
        : confirmedLocal;
      const isDone = Boolean(
        (lessonResult as any)?.isCompleted ||
        candidateIds.some((cid) => completedIds.includes(cid))
      );
      setIsCompleted(isDone);
      setIsPendingSync(!isDone && pendingList.some((p) => candidateIds.includes(String(p.lessonId))));
    } catch (err: any) {
      console.warn('Failed to load lesson from database', err);
      setLoadError(err?.message || 'Failed to load lesson.');
    } finally {
      setLoading(false);
    }
  }, [activeTech]);

  useEffect(() => {
    const id = lessonId || lessonSlug || currentId;
    if (id) {
      setCurrentId(id);
      loadLesson(id);
    }
  }, [lessonId, lessonSlug, loadLesson]);

  const handleCopy = (text: string) => {
    Clipboard.setString(text);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleResetCode = () => {
    setUserCode('');
    setValidationResult(null);
    setTaskResult(null);
    setPromptEvalResult(null);
    setShowErrorCard(false);
    setSubmissionFeedback(null);
    setShowLivePreview(false);
  };

  // Check Code / Prompt for Errors & Quality
  const handleCheckCode = () => {
    setSubmissionFeedback(null);

    if (activeTech === 'prompt-engineering' || activeTech === 'prompt') {
      const promptEval = verifyPromptTask(userCode, lesson?.practiceTask);
      setPromptEvalResult(promptEval);
      setShowErrorCard(true);
      return;
    }

    const referenceSolution = getLessonSolution(lesson, activeTech);
    const syntaxCheck = validateCode(userCode, activeTech);
    setValidationResult(syntaxCheck);

    const taskCheck = verifyPracticeTask(userCode, lesson?.practiceTask, referenceSolution, activeTech);
    setTaskResult(taskCheck);

    setShowErrorCard(true);

    if (syntaxCheck.isValid && taskCheck.allPassed) {
      setSubmissionFeedback({
        type: 'success',
        message: '✓ All checks passed! Your solution is verified and ready to Submit.'
      });
    }
  };

  // Solve with AI: generates or injects verified solution, re-validates, and immediately marks complete & saves progress
  const handleSolveWithAi = async () => {
    if (!lesson) return;
    setAiSolving(true);
    setSubmissionFeedback(null);

    try {
      const referenceSolution = getLessonSolution(lesson, activeTech) || lesson.practiceTask?.starterCode || '';
      let solvedCode = referenceSolution;

      if (!solvedCode && (activeTech === 'prompt' || activeTech === 'prompt-engineering')) {
        solvedCode = lesson.practiceTask?.starterCode || 'Act as an expert developer and analyze the requirements.';
      }

      // 1. Populate into practice editor
      setUserCode(solvedCode);

      // 2. Re-evaluate checks immediately (passes 100%)
      if (activeTech === 'prompt-engineering' || activeTech === 'prompt') {
        const promptEval = verifyPromptTask(solvedCode, lesson.practiceTask);
        setPromptEvalResult(promptEval);
      } else {
        const syntaxCheck = validateCode(solvedCode, activeTech);
        setValidationResult(syntaxCheck);
        const taskCheck = verifyPracticeTask(solvedCode, lesson.practiceTask, solvedCode, activeTech);
        setTaskResult(taskCheck);
      }

      // 3. Complete and save lesson progress immediately (server-confirmed first)
      const lessonResolvedId = resolveLessonId(lesson, currentId);
      const additionalIds = [lesson._id, lesson.id, lesson.slug].filter(Boolean) as string[];
      await fullstackApi.completeLesson(lessonResolvedId, activeTech, solvedCode, additionalIds);

      setIsCompleted(true);
      setIsPendingSync(false);
      setShowErrorCard(false);
      setSubmissionFeedback({
        type: 'success',
        message: '✨ AI Fix applied! Solution verified and lesson progress saved.'
      });

      // 4. If course is complete (no next lesson)
      if (!nextLesson) {
        void fetchStreakCount();
        setShowStreakModal(true);
      }
    } catch (err: any) {
      console.warn('AI Fix or progress save error:', err);
      setIsPendingSync(true);
      setSubmissionFeedback({
        type: 'error',
        message: err?.message || 'AI Fix could not be completed or saved to the server. Your code is preserved for retry.'
      });
    } finally {
      setAiSolving(false);
    }
  };

  // Directly apply the verified reference solution from the modal
  const handleApplyReferenceSolution = (codeToApply: string) => {
    setUserCode(codeToApply);
    setShowReferenceModal(false);

    if (activeTech === 'prompt-engineering' || activeTech === 'prompt') {
      const promptEval = verifyPromptTask(codeToApply, lesson?.practiceTask);
      setPromptEvalResult(promptEval);
    } else {
      const syntaxCheck = validateCode(codeToApply, activeTech);
      setValidationResult(syntaxCheck);
      const taskCheck = verifyPracticeTask(codeToApply, lesson?.practiceTask, codeToApply, activeTech);
      setTaskResult(taskCheck);
    }

    setShowErrorCard(true);
    setSubmissionFeedback({
      type: 'success',
      message: '✓ Solution inserted into editor! Ready to Submit.'
    });
  };

  // Handle typing with Auto-Closing HTML Tags
  const handleCodeChange = (text: string) => {
    if (activeTech === 'prompt-engineering' || activeTech === 'prompt') {
      setUserCode(text);
      if (submissionFeedback) setSubmissionFeedback(null);
      return;
    }

    if (activeTech === 'html') {
      const { updatedText, cursorOffset } = autoCloseHtmlTag(text, userCode);
      setUserCode(updatedText);

      if (cursorOffset !== null) {
        setCursorSelection({ start: cursorOffset, end: cursorOffset });
        setTimeout(() => {
          setCursorSelection(undefined);
        }, 50);
      }
    } else {
      setUserCode(text);
    }

    if (submissionFeedback) setSubmissionFeedback(null);
  };

  // Quick tag or prompt snippet insertion
  const handleInsertTag = (tagSnippet: string) => {
    setUserCode(prev => {
      const trimmed = prev.trimEnd();
      return trimmed ? `${trimmed}\n${tagSnippet}` : tagSnippet;
    });
    if (showLivePreview) {
      setShowLivePreview(false);
    }
  };

  const handleSubmitSolution = async (alertOnError: boolean = false): Promise<boolean> => {
    if (!lesson) return false;
    setSubmitting(true);
    setSubmissionFeedback(null);

    const failWith = (message: string): false => {
      setShowErrorCard(true);
      setSubmissionFeedback({ type: 'error', message });
      if (alertOnError) {
        Alert.alert('Cannot Complete Lesson', message);
      }
      setSubmitting(false);
      return false;
    };

    try {
      const trimmed = (userCode || '').trim();
      if (!trimmed) {
        return failWith('Please write your code or tap "AI Fix" before submitting.');
      }

      if (activeTech === 'prompt-engineering' || activeTech === 'prompt') {
        const promptEval = verifyPromptTask(userCode, lesson.practiceTask);
        setPromptEvalResult(promptEval);

        if (!promptEval.allPassed && promptEval.score < 50) {
          return failWith(promptEval.feedback);
        }

        const lessonResolvedId = resolveLessonId(lesson, currentId);
        const additionalIds = [lesson._id, lesson.id, lesson.slug].filter(Boolean) as string[];
        await fullstackApi.completeLesson(lessonResolvedId, activeTech, userCode, additionalIds);

        setIsCompleted(true);
        setIsPendingSync(false);
        setShowErrorCard(false);
        setSubmissionFeedback({
          type: 'success',
          message: `✓ Excellent Prompt! Score: ${promptEval.score}%. Progress saved successfully.`
        });
        setSubmitting(false);

        if (!nextLesson) {
          void fetchStreakCount();
          setShowStreakModal(true);
        }
        return true;
      }

      // 1. Run Structural Syntax Check (language-aware)
      const syntaxCheck = validateCode(userCode, activeTech);
      setValidationResult(syntaxCheck);

      if (!syntaxCheck.isValid && syntaxCheck.errors.length > 0) {
        return failWith(`Fix the ${syntaxCheck.errors.length} syntax error(s) before submitting, or tap "AI Fix".`);
      }

      // 2. Run Task Requirements Check
      const referenceSolution = getLessonSolution(lesson, activeTech);
      const taskCheck = verifyPracticeTask(userCode, lesson.practiceTask, referenceSolution, activeTech);
      setTaskResult(taskCheck);

      if (!taskCheck.allPassed) {
        const missing = taskCheck.checks.filter(c => !c.passed).length;
        return failWith(`${missing} requirement(s) not met. Tap "AI Fix" to complete automatically.`);
      }

      // 3. Save Progress to Database via API (server-confirmed only)
      const lessonResolvedId = resolveLessonId(lesson, currentId);
      const additionalIds = [lesson._id, lesson.id, lesson.slug].filter(Boolean) as string[];
      await fullstackApi.completeLesson(lessonResolvedId, activeTech, userCode, additionalIds);

      setIsCompleted(true);
      setIsPendingSync(false);
      setShowErrorCard(false);
      setSubmissionFeedback({
        type: 'success',
        message: '✓ Perfect! Your code passed all checks and progress is saved.'
      });

      if (!nextLesson) {
        void fetchStreakCount();
        setShowStreakModal(true);
      }
      return true;
    } catch (err: any) {
      const msg = err?.message || 'Failed to submit practice. Please check your connection and try again.';
      const pending = await getPendingCompletions(activeTech).catch(() => []);
      setIsPendingSync(pending.length > 0);
      setSubmissionFeedback({
        type: 'error',
        message: msg
      });
      if (alertOnError) {
        Alert.alert('Save Failed', msg);
      }
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  // Sibling Lessons Lookup
  const techLessons = useMemo(() => (activeCourse?.modules || []).flatMap(m => m.lessons || []), [activeCourse]);

  const currentIndex = techLessons.findIndex(
    l => l._id === currentId || l.id === currentId || l.slug === currentId || (lesson && (l._id === lesson._id || l.slug === lesson.slug))
  );

  const prevLesson = currentIndex > 0 ? techLessons[currentIndex - 1] : null;
  const nextLesson = currentIndex >= 0 && currentIndex < techLessons.length - 1 ? techLessons[currentIndex + 1] : null;

  const currentTrackIndex = useMemo(() => {
    return FULLSTACK_TRACKS.findIndex(
      t => t.id === activeTech || t.id.toLowerCase() === activeTech.toLowerCase()
    );
  }, [activeTech]);

  const nextTrack = currentTrackIndex >= 0 && currentTrackIndex < FULLSTACK_TRACKS.length - 1
    ? FULLSTACK_TRACKS[currentTrackIndex + 1]
    : null;

  const navigateToSiblingLesson = (sibling: HtmlLesson) => {
    const target = sibling._id || sibling.id || sibling.slug || '';
    if (target) {
      setCurrentId(target);
      setSubmissionFeedback(null);
      setValidationResult(null);
      setTaskResult(null);
      setShowErrorCard(false);
      setShowLivePreview(false);
      setShowReferenceModal(false);
      loadLesson(target);
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
    }
  };

  const handleCompleteAndNext = async (sibling: HtmlLesson) => {
    // Already completed on server: navigate immediately without re-submitting empty HTML code
    if (isCompleted) {
      navigateToSiblingLesson(sibling);
      return;
    }

    // Never auto-submit empty/unvalidated HTML code when advancing from an incomplete lesson
    const saved = await handleSubmitSolution(true);
    if (saved) {
      navigateToSiblingLesson(sibling);
    }
  };

  const referenceSolution = useMemo(() => getLessonSolution(lesson, activeTech), [lesson, activeTech]);
  const syntaxErrorsCount = validationResult?.errors?.length || 0;

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Icon name="chevron-left" size={24} color={COLORS.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.topBarTitle}>Loading Lesson...</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.loaderContainer}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!lesson) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
            <Icon name="chevron-left" size={24} color={COLORS.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.topBarTitle}>Lesson Not Found</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>{loadError || 'Could not load the requested lesson.'}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
              onPress={() => loadLesson(currentId || targetId)}
            >
              <Text style={styles.primaryBtnText}>Retry</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: '#64748B' }]}
              onPress={() => navigation.goBack()}
            >
              <Text style={styles.primaryBtnText}>Back to Course</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

      {/* Top Header Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Icon name="chevron-left" size={24} color={COLORS.textPrimary} />
        </TouchableOpacity>

        <View style={styles.topBarCenter}>
          <Text style={styles.topBarSubtitle} numberOfLines={1}>
            {lesson.moduleTitle || `${activeTech.toUpperCase()} Course`}
          </Text>
          <Text style={styles.topBarTitle} numberOfLines={1}>
            {lesson.title}
          </Text>
        </View>

        <TouchableOpacity
          style={[
            styles.completeCheckBtn,
            isCompleted && styles.completeCheckBtnActive,
            !isCompleted && isPendingSync && { backgroundColor: '#FEF3C7', borderColor: '#F59E0B', borderWidth: 1 }
          ]}
          activeOpacity={0.7}
          onPress={() => {
            if (isCompleted) {
              setSubmissionFeedback({
                type: 'success',
                message: '✓ Lesson is already completed and synced.'
              });
              return;
            }
            void handleSubmitSolution(true);
          }}
          accessibilityLabel="Mark lesson as completed"
        >
          <Icon name="check" size={16} color={isCompleted ? '#FFFFFF' : isPendingSync ? '#B45309' : '#94A3B8'} />
        </TouchableOpacity>
      </View>

      <ScrollView
        ref={scrollViewRef}
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        {/* ==================================================
            1. LESSON HEADER CARD
            ================================================== */}
        <View style={styles.cardContainer}>
          <View style={[styles.lessonOrderPill, { backgroundColor: theme.pillBg }]}>
            <Text style={[styles.lessonOrderPillText, { color: theme.pillText }]}>
              LESSON {currentIndex >= 0 ? currentIndex + 1 : lesson.order} OF {techLessons.length || 25}
            </Text>
          </View>
          <Text style={styles.lessonHeaderTitle}>{lesson.title}</Text>
          {lesson.learningObjective ? (
            <Text style={styles.lessonSubtitleText}>{lesson.learningObjective}</Text>
          ) : lesson.description ? (
            <Text style={styles.lessonSubtitleText}>{lesson.description}</Text>
          ) : null}
        </View>

        {/* ==================================================
            2. CORE CONCEPT CARD
            ================================================== */}
        <View style={styles.cardContainer}>
          <View style={styles.sectionHeadingRow}>
            <View style={[styles.iconLogoBadge, { backgroundColor: theme.pillBg }]}>
              <Icon name="book-open" size={18} color={theme.primary} />
            </View>
            <Text style={styles.sectionHeading}>Core Concept</Text>
          </View>
          <Text style={styles.conceptBodyText}>{lesson.concept}</Text>
        </View>

        {/* ==================================================
            3. PRACTICE WORKSPACE CARD
            ================================================== */}
        <View style={[styles.cardContainer, { borderWidth: 1.5, borderColor: theme.primary }]}>
          <View style={styles.practiceHeaderRow}>
            <View style={styles.sectionHeadingRow}>
              <View style={[styles.iconLogoBadge, { backgroundColor: theme.pillBg }]}>
                <Icon name="terminal" size={18} color={theme.primary} />
              </View>
              <Text style={styles.sectionHeading}>Practice Workspace</Text>
            </View>
            <TouchableOpacity onPress={handleResetCode} style={styles.resetBtn}>
              <Text style={styles.resetBtnText}>Reset</Text>
            </TouchableOpacity>
          </View>

          {lesson.practiceTask?.description ? (
            <Text style={styles.taskDescText}>
              {lesson.practiceTask.description}
            </Text>
          ) : null}

          {/* REFERENCE CODE POPUP MODAL TRIGGER BUTTON */}
          {lesson.codeExample ? (
            <TouchableOpacity
              style={[styles.referencePopupBtn, { backgroundColor: theme.pillBg, borderColor: theme.accentBg }]}
              onPress={() => setShowReferenceModal(true)}
              activeOpacity={0.8}
            >
              <Text style={[styles.referencePopupBtnText, { color: theme.primary }]} numberOfLines={1}>
                View Reference Code & Output
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* QUICK TOOLBAR (HTML OR PROMPT SNIPPETS) */}
          <View style={styles.tagToolbarWrap}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tagToolbarScroll}>
              {(activeTech === 'prompt-engineering' || activeTech === 'prompt' ? QUICK_PROMPT_ELEMENTS : QUICK_ELEMENTS).map((elem, idx) => (
                <TouchableOpacity
                  key={idx}
                  style={styles.tagButton}
                  onPress={() => handleInsertTag(elem.snippet)}
                >
                  <Text style={[styles.tagButtonText, { color: theme.primary }]}>{elem.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* PRACTICE CODE EDITOR OR LIVE PREVIEW */}
          {!showLivePreview ? (
            <View style={styles.editorBox}>
              <TextInput
                style={styles.codeInput}
                multiline
                value={userCode}
                onChangeText={handleCodeChange}
                selection={cursorSelection}
                onSelectionChange={(e) => setCursorSelection(e.nativeEvent.selection)}
                placeholder={activeTech === 'prompt-engineering' || activeTech === 'prompt' ? "Write your prompt here... e.g. [ROLE] Act as a Senior AI Architect..." : "Type your code here..."}
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                textAlignVertical="top"
              />
            </View>
          ) : (
            <View style={styles.browserFrame}>
              <View style={styles.browserHeader}>
                <View style={styles.browserDotsRow}>
                  <View style={[styles.browserDot, { backgroundColor: '#EF4444' }]} />
                  <View style={[styles.browserDot, { backgroundColor: '#F59E0B' }]} />
                  <View style={[styles.browserDot, { backgroundColor: '#10B981' }]} />
                </View>
                <View style={styles.browserUrlBar}>
                  <Icon name="globe" size={11} color="#64748B" />
                  <Text style={styles.browserUrlText}>http://localhost/preview.html</Text>
                </View>
              </View>
              <View style={styles.webviewContainer}>
                <WebView
                  originWhitelist={['*']}
                  source={{ html: buildPreviewHtml(userCode) }}
                  style={styles.webview}
                  javaScriptEnabled={true}
                  domStorageEnabled={true}
                />
              </View>
            </View>
          )}

          {/* Error / Checks Inspector Card */}
          {showErrorCard && (
            (activeTech === 'prompt-engineering' || activeTech === 'prompt') && promptEvalResult ? (
              <View style={[styles.checkInspectorCard, promptEvalResult.allPassed ? styles.checkInspectorSuccess : styles.checkInspectorError]}>
                <View style={styles.inspectorHeaderRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                    <Icon
                      name={promptEvalResult.allPassed ? 'check-circle' : 'alert-circle'}
                      size={16}
                      color={promptEvalResult.allPassed ? '#059669' : '#DC2626'}
                    />
                    <Text style={[styles.inspectorTitle, { color: promptEvalResult.allPassed ? '#059669' : '#DC2626' }]}>
                      {promptEvalResult.allPassed ? `Prompt Quality Score: ${promptEvalResult.score}% (Ready to Submit)` : `Needs Improvement (${promptEvalResult.score}%)`}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setShowErrorCard(false)}>
                    <Icon name="x-circle" size={16} color="#64748B" />
                  </TouchableOpacity>
                </View>

                {promptEvalResult.checks && promptEvalResult.checks.length > 0 && (
                  <View style={{ marginTop: 8 }}>
                    {promptEvalResult.checks.map((chk, idx) => (
                      <View key={idx} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <Icon name={chk.passed ? 'check' : 'x'} size={12} color={chk.passed ? '#059669' : '#DC2626'} />
                        <Text style={{ fontSize: 12, color: chk.passed ? '#059669' : '#DC2626', flex: 1 }}>
                          {chk.description}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

                {promptEvalResult.strengths && promptEvalResult.strengths.length > 0 && (
                  <View style={{ marginTop: 6 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#047857', marginBottom: 2 }}>💪 Strengths:</Text>
                    {promptEvalResult.strengths.map((str, idx) => (
                      <Text key={idx} style={{ fontSize: 12, color: '#065F46', marginLeft: 6 }}>• {str}</Text>
                    ))}
                  </View>
                )}

                {promptEvalResult.improvements && promptEvalResult.improvements.length > 0 && (
                  <View style={{ marginTop: 6 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#B45309', marginBottom: 2 }}>💡 Suggestions:</Text>
                    {promptEvalResult.improvements.map((imp, idx) => (
                      <Text key={idx} style={{ fontSize: 12, color: '#92400E', marginLeft: 6 }}>• {imp}</Text>
                    ))}
                  </View>
                )}

                {!promptEvalResult.allPassed && (
                  <TouchableOpacity
                    style={styles.cardSolveAiBtn}
                    onPress={handleSolveWithAi}
                    disabled={aiSolving}
                  >
                    {aiSolving ? (
                      <ActivityIndicator size="small" color="#7C3AED" />
                    ) : (
                      <Text style={styles.cardSolveAiBtnText} numberOfLines={1}>Solve with AI (Auto-Generate Optimal Prompt)</Text>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              (() => {
                const syntaxErrors = validationResult?.errors || [];
                const taskChecks = taskResult?.checks || [];
                const allPassed = (validationResult?.isValid ?? true) && (taskResult ? taskResult.allPassed : true) && !!userCode.trim();

                return (
                  <View style={[styles.checkInspectorCard, allPassed ? styles.checkInspectorSuccess : styles.checkInspectorError]}>
                    <View style={styles.inspectorHeaderRow}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                        <Icon
                          name={allPassed ? 'check-circle' : 'alert-circle'}
                          size={16}
                          color={allPassed ? '#059669' : '#DC2626'}
                        />
                        <Text style={[styles.inspectorTitle, { color: allPassed ? '#059669' : '#DC2626' }]}>
                          {allPassed ? '✓ All Requirements Satisfied!' : `⚠️ Task Checks & Errors (${syntaxErrors.length + taskChecks.filter(c => !c.passed).length} Issues)`}
                        </Text>
                      </View>
                      <TouchableOpacity onPress={() => setShowErrorCard(false)}>
                        <Icon name="x-circle" size={16} color="#64748B" />
                      </TouchableOpacity>
                    </View>

                    {allPassed ? (
                      <Text style={{ fontSize: 12, color: '#047857', marginTop: 4 }}>
                        Your solution satisfies all requirements! Tap "Submit" to record your progress.
                      </Text>
                    ) : null}

                    {/* Syntax Errors List */}
                    {syntaxErrors.length > 0 && (
                      <View style={styles.errorList}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#991B1B', textTransform: 'uppercase' }}>
                          Syntax Issues:
                        </Text>
                        {syntaxErrors.map((err, eIdx) => (
                          <View key={eIdx} style={styles.errorItemBox}>
                            <Text style={styles.errorProblemText}>
                              Line {err.line || 1}: {err.problem}
                            </Text>
                            {err.suggestion ? (
                              <Text style={styles.errorSuggestionText}>
                                Tip: {err.suggestion}
                              </Text>
                            ) : null}
                          </View>
                        ))}
                      </View>
                    )}

                    {/* Task Requirements Checks */}
                    {taskChecks.length > 0 && (
                      <View style={{ marginTop: 8 }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', textTransform: 'uppercase', marginBottom: 4 }}>
                          Task Requirements:
                        </Text>
                        {taskChecks.map((chk, idx) => (
                          <View key={idx} style={{ marginBottom: 5 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <Icon name={chk.passed ? 'check' : 'x'} size={13} color={chk.passed ? '#059669' : '#DC2626'} />
                              <Text style={{ fontSize: 12, color: chk.passed ? '#059669' : '#DC2626', fontWeight: chk.passed ? '500' : '700', flex: 1 }}>
                                {chk.description}
                              </Text>
                            </View>
                            {!chk.passed && chk.suggestion ? (
                              <Text style={{ fontSize: 11, color: '#B91C1C', marginLeft: 19, marginTop: 1 }}>
                                💡 {chk.suggestion}
                              </Text>
                            ) : null}
                          </View>
                        ))}
                      </View>
                    )}

                    {/* Solve with AI Button inside Inspector */}
                    {!allPassed && (
                      <TouchableOpacity
                        style={styles.cardSolveAiBtn}
                        onPress={handleSolveWithAi}
                        disabled={aiSolving}
                      >
                        {aiSolving ? (
                          <ActivityIndicator size="small" color="#7C3AED" />
                        ) : (
                          <Text style={styles.cardSolveAiBtnText} numberOfLines={1}>Solve with AI (Fix Code Automatically)</Text>
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })()
            )
          )}

          {/* ACTION CONTROL BUTTONS */}
          <View style={styles.actionButtonsRow}>
            {/* Check Code Button */}
            <TouchableOpacity
              style={[styles.checkCodeBtn, { backgroundColor: theme.pillBg, borderColor: theme.accentBg }]}
              activeOpacity={0.8}
              onPress={handleCheckCode}
            >
              <Text style={[styles.checkCodeBtnText, { color: theme.primary }]} numberOfLines={1}>
                {activeTech === 'prompt-engineering' || activeTech === 'prompt' ? 'Check Prompt' : 'Check Code'}
              </Text>
            </TouchableOpacity>

            {/* Solve with AI Button */}
            <TouchableOpacity
              style={[styles.solveAiBtn, { backgroundColor: '#F3E8FF', borderColor: '#DDD6FE' }]}
              activeOpacity={0.8}
              disabled={aiSolving}
              onPress={handleSolveWithAi}
            >
              {aiSolving ? (
                <ActivityIndicator size="small" color="#7C3AED" />
              ) : (
                <Text style={styles.solveAiBtnText} numberOfLines={1}>AI Fix</Text>
              )}
            </TouchableOpacity>

            {/* Live Preview Toggle for HTML / CSS */}
            {activeTech !== 'prompt-engineering' && activeTech !== 'prompt' && (
              <TouchableOpacity
                style={styles.previewToggleBtn}
                activeOpacity={0.8}
                onPress={() => setShowLivePreview(prev => !prev)}
              >
                <Text style={styles.previewToggleBtnText} numberOfLines={1}>
                  {showLivePreview ? 'Editor' : 'Preview'}
                </Text>
              </TouchableOpacity>
            )}

            {/* Submit Button */}
            <TouchableOpacity
              style={[styles.submitBtn, { backgroundColor: theme.primary }, submitting && { opacity: 0.7 }]}
              activeOpacity={0.85}
              disabled={submitting}
              onPress={() => { void handleSubmitSolution(false); }}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.submitBtnText} numberOfLines={1}>Submit</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Submission Feedback Banner */}
          {submissionFeedback && (
            <View
              style={[
                styles.feedbackBox,
                submissionFeedback.type === 'success' ? styles.feedbackSuccess : styles.feedbackError
              ]}
            >
              <View style={styles.feedbackRow}>
                <Icon
                  name={submissionFeedback.type === 'success' ? 'check-circle' : 'alert-circle'}
                  size={18}
                  color={submissionFeedback.type === 'success' ? '#047857' : '#DC2626'}
                />
                <Text
                  style={[
                    styles.feedbackText,
                    submissionFeedback.type === 'success' ? styles.feedbackTextSuccess : styles.feedbackTextError
                  ]}
                >
                  {submissionFeedback.message}
                </Text>
              </View>

              {/* Direct 1-tap Next Lesson Button when completed! */}
              {submissionFeedback.type === 'success' && nextLesson && (
                <TouchableOpacity
                  style={styles.feedbackActionBtn}
                  activeOpacity={0.85}
                  onPress={() => handleCompleteAndNext(nextLesson)}
                >
                  <Text style={styles.feedbackActionBtnText}>
                    Continue to Next Lesson ({nextLesson.order || currentIndex + 2}) ➔
                  </Text>
                </TouchableOpacity>
              )}

              {/* Direct 1-tap AI Fix & Complete button when error occurs */}
              {submissionFeedback.type === 'error' && (
                <TouchableOpacity
                  style={styles.feedbackAiBtn}
                  activeOpacity={0.85}
                  onPress={handleSolveWithAi}
                >
                  <Text style={styles.feedbackAiBtnText}>
                    ✨ Solve with AI & Complete Lesson
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        {/* ==================================================
            4. LESSON NAVIGATION FOOTER
            ================================================== */}
        <View style={styles.bottomNavRow}>
          {prevLesson ? (
            <TouchableOpacity
              style={styles.siblingNavBtn}
              onPress={() => navigateToSiblingLesson(prevLesson)}
              activeOpacity={0.8}
            >
              <Text style={styles.siblingNavText} numberOfLines={1}>Previous</Text>
            </TouchableOpacity>
          ) : null}

          {nextLesson ? (
                    <TouchableOpacity
                      style={[
                        styles.nextLessonDarkBtn,
                        { backgroundColor: isCompleted ? '#059669' : '#0F172A' },
                        !prevLesson && { flex: 1 }
                      ]}
                      onPress={() => {
                        if (!isCompleted) {
                          Alert.alert(
                            'Complete Current Lesson 🔒',
                            'Please check and submit your code for this lesson before proceeding to the next lesson.',
                            [
                              { text: 'Check Code Now', onPress: () => { void handleSubmitSolution(true); } }
                            ]
                          );
                        } else {
                          void handleCompleteAndNext(nextLesson);
                        }
                      }}
                      activeOpacity={0.85}
                    >
              <Text
                style={styles.nextLessonDarkBtnText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {isCompleted ? 'Next Lesson ➔' : 'Next Lesson 🔒'}
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[
                styles.nextLessonDarkBtn,
                { backgroundColor: '#10B981' },
                !prevLesson && { flex: 1 }
              ]}
              onPress={async () => {
                if (isCompleted) {
                  void fetchStreakCount();
                  setShowStreakModal(true);
                  return;
                }
                await handleSubmitSolution();
              }}
              activeOpacity={0.85}
            >
              <Text
                style={styles.nextLessonDarkBtnText}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {nextTrack ? `Next: ${nextTrack.title} ➔` : 'Complete Course 🏆'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      {/* ==================================================
          POPUP MODAL: REFERENCE CODE & OUTPUT PREVIEW
          ================================================== */}
      <Modal
        visible={showReferenceModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowReferenceModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={[styles.iconLogoBadge, { backgroundColor: theme.pillBg }]}>
                  <Icon name="file-text" size={18} color={theme.primary} />
                </View>
                <Text style={styles.modalTitle}>Reference Code & Output</Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowReferenceModal(false)}
                style={styles.modalCloseBtn}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Icon name="x" size={20} color="#64748B" />
              </TouchableOpacity>
            </View>

            {/* Modal Content */}
            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
              <View style={styles.exampleHeaderRow}>
                <Text style={styles.referenceSubheading}>
                  {activeTech === 'prompt-engineering' || activeTech === 'prompt' ? 'Verified Prompt Solution' : 'Verified Task Solution'}
                </Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <TouchableOpacity
                    style={[styles.copyBtn, { backgroundColor: '#EFF6FF' }]}
                    onPress={() => handleApplyReferenceSolution(referenceSolution)}
                  >
                    <Text style={[styles.copyBtnText, { color: '#2563EB' }]}>Insert</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.copyBtn, { backgroundColor: theme.pillBg }]}
                    onPress={() => handleCopy(referenceSolution)}
                  >
                    <Text style={[styles.copyBtnText, { color: theme.primary }]}>
                      {copiedCode ? 'Copied!' : 'Copy'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.codeSnippetBox}>
                <Text style={styles.codeText}>{referenceSolution}</Text>
              </View>

              {lesson?.codeExample && lesson.codeExample !== referenceSolution && (
                <>
                  <Text style={styles.referenceSubheading}>Concept Demonstration Snippet</Text>
                  <View style={[styles.codeSnippetBox, { backgroundColor: '#1E293B', marginBottom: 12 }]}>
                    <Text style={styles.codeText}>{lesson.codeExample}</Text>
                  </View>
                </>
              )}

              <Text style={styles.referenceSubheading}>
                {activeTech === 'prompt-engineering' || activeTech === 'prompt' ? 'Expected AI Model Output' : 'Output Preview'}
              </Text>
              {activeTech === 'prompt-engineering' || activeTech === 'prompt' ? (
                <View style={[styles.codeSnippetBox, { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0', marginTop: 6 }]}>
                  <Text style={[styles.codeText, { color: '#0F172A' }]}>
                    {lesson?.expectedOutput || 'AI model output response example.'}
                  </Text>
                </View>
              ) : (
                <View style={styles.exampleOutputWrap}>
                  <View style={styles.exampleOutputHeader}>
                    <View style={styles.browserDotsMini}>
                      <View style={[styles.dotMini, { backgroundColor: '#EF4444' }]} />
                      <View style={[styles.dotMini, { backgroundColor: '#F59E0B' }]} />
                      <View style={[styles.dotMini, { backgroundColor: '#10B981' }]} />
                    </View>
                    <Text style={styles.exampleOutputLabel}>Live Preview</Text>
                  </View>
                  <View style={styles.exampleWebviewBox}>
                    <WebView
                      originWhitelist={['*']}
                      source={{ html: buildPreviewHtml(referenceSolution || lesson?.codeExample || '') }}
                      style={styles.exampleWebview}
                      javaScriptEnabled={true}
                      domStorageEnabled={true}
                    />
                  </View>
                </View>
              )}
            </ScrollView>

            {/* Modal Bottom Action */}
            <TouchableOpacity
              style={[styles.modalDoneBtn, { backgroundColor: theme.primary }]}
              onPress={() => setShowReferenceModal(false)}
            >
              <Text style={styles.modalDoneBtnText}>Got It, Back to Practice</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      {/* COURSE COMPLETION & FLYING FLAMES STREAK POPUP */}
      <CourseCompletionStreakModal
        visible={showStreakModal}
        courseTitle={activeCourse?.title || `${activeTech.toUpperCase()} Course`}
        newStreak={streakCount}
        onClose={() => setShowStreakModal(false)}
        onViewCertificate={() => {
          setShowStreakModal(false);
          if (activeTech === 'fullstack') {
            navigation.navigate('FullStackCertificate');
          } else {
            navigation.navigate('Certificates');
          }
        }}
        nextCourseTitle={nextTrack ? nextTrack.title : null}
        onNextCourse={() => {
          setShowStreakModal(false);
          if (nextTrack) {
            navigation.replace('HtmlCourse', { tech: nextTrack.id });
          } else {
            navigation.goBack();
          }
        }}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC'
  },
  topBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0'
  },
  backButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: '#F1F5F9'
  },
  topBarCenter: {
    flex: 1,
    alignItems: 'center',
    marginHorizontal: 10
  },
  topBarSubtitle: {
    fontSize: 10,
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.5
  },
  topBarTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A'
  },
  completeCheckBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center'
  },
  completeCheckBtnActive: {
    backgroundColor: '#10B981'
  },
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC'
  },
  contentContainer: {
    padding: 16,
    paddingBottom: 40
  },
  loaderContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24
  },
  emptyText: {
    fontSize: 15,
    color: '#64748B',
    marginBottom: 16
  },
  primaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF'
  },

  /* CARD CONTAINER PATTERN */
  cardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2
  },

  /* LESSON HEADER */
  lessonOrderPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    marginBottom: 10
  },
  lessonOrderPillText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.5
  },
  lessonHeaderTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6
  },
  lessonSubtitleText: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 19
  },

  /* SECTION HEADINGS & BADGES */
  sectionHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  iconLogoBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sectionHeading: {
    fontSize: 16.5,
    fontWeight: '800',
    color: '#0F172A'
  },
  conceptBodyText: {
    fontSize: 13.5,
    color: '#334155',
    lineHeight: 21,
    marginTop: 10
  },

  /* PRACTICE WORKSPACE */
  practiceHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6
  },
  resetBtnText: {
    fontSize: 11,
    color: '#64748B'
  },
  taskDescText: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 19,
    marginBottom: 12
  },

  /* POPUP TRIGGER BUTTON */
  referencePopupBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12
  },
  referencePopupBtnText: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center'
  },

  /* TAG TOOLBAR */
  tagToolbarWrap: {
    marginBottom: 10
  },
  tagToolbarScroll: {
    gap: 6
  },
  tagButton: {
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  tagButtonText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 11.5,
    fontWeight: '700'
  },

  /* EDITOR & PREVIEW WORKSPACE */
  editorBox: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 12,
    minHeight: 185,
    marginBottom: 14
  },
  codeInput: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 13,
    color: '#F8FAFC',
    minHeight: 175,
    padding: 0
  },
  browserFrame: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    overflow: 'hidden',
    marginBottom: 14
  },
  browserHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 8
  },
  browserDotsRow: {
    flexDirection: 'row',
    gap: 4
  },
  browserDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  browserUrlBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  browserUrlText: {
    fontSize: 10,
    color: '#64748B'
  },
  webviewContainer: {
    height: 210,
    backgroundColor: '#FFFFFF'
  },
  webview: {
    flex: 1,
    backgroundColor: '#FFFFFF'
  },

  /* CHECK INSPECTOR CARD */
  checkInspectorCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1.5,
    padding: 12,
    marginBottom: 14
  },
  checkInspectorError: {
    borderColor: '#FCA5A5',
    backgroundColor: '#FEF2F2'
  },
  checkInspectorSuccess: {
    borderColor: '#A7F3D0',
    backgroundColor: '#F0FDF4'
  },
  inspectorHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6
  },
  inspectorTitle: {
    fontSize: 13,
    fontWeight: '700'
  },
  errorList: {
    gap: 6,
    marginTop: 4
  },
  errorItemBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 6,
    padding: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#EF4444'
  },
  errorProblemText: {
    fontSize: 12,
    color: '#DC2626',
    fontWeight: '600'
  },
  errorSuggestionText: {
    fontSize: 11,
    color: '#7F1D1D',
    marginTop: 2
  },

  /* ACTION CONTROL BUTTONS */
  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 6
  },
  checkCodeBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 42,
    paddingHorizontal: 2,
    borderRadius: 10,
    borderWidth: 1
  },
  checkCodeBtnText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center'
  },
  solveAiBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 42,
    paddingHorizontal: 2,
    borderRadius: 10,
    borderWidth: 1
  },
  solveAiBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#7C3AED',
    textAlign: 'center'
  },
  cardSolveAiBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3E8FF',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#DDD6FE'
  },
  cardSolveAiBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#7C3AED',
    textAlign: 'center'
  },
  previewToggleBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
    height: 42,
    paddingHorizontal: 2,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  previewToggleBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center'
  },
  submitBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10B981',
    height: 42,
    paddingHorizontal: 2,
    borderRadius: 10
  },
  submitBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center'
  },
  feedbackBox: {
    padding: 12,
    borderRadius: 10,
    marginTop: 10
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  feedbackActionBtn: {
    marginTop: 10,
    backgroundColor: '#0F172A',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  feedbackActionBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700'
  },
  feedbackAiBtn: {
    marginTop: 10,
    backgroundColor: '#7C3AED',
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  feedbackAiBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700'
  },
  feedbackSuccess: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0'
  },
  feedbackError: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA'
  },
  feedbackText: {
    fontSize: 12,
    flex: 1
  },
  feedbackTextSuccess: {
    color: '#047857'
  },
  feedbackTextError: {
    color: '#B91C1C'
  },

  /* BOTTOM NAVIGATION BUTTONS */
  bottomNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    marginBottom: 24
  },
  siblingNavBtn: {
    flex: 0.65,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0'
  },
  siblingNavText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B'
  },
  nextLessonDarkBtn: {
    flex: 1.35,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3
  },
  nextLessonDarkBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center'
  },

  /* POPUP MODAL STYLES */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    padding: 16
  },
  modalContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    maxHeight: '85%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 10
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    marginBottom: 12
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A'
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center'
  },
  modalBody: {
    marginBottom: 14
  },
  referenceSubheading: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 6,
    marginTop: 4
  },
  exampleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6
  },
  copyBtnText: {
    fontSize: 11,
    fontWeight: '700'
  },
  codeSnippetBox: {
    backgroundColor: '#0F172A',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12
  },
  codeText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 12.5,
    color: '#E2E8F0',
    lineHeight: 19
  },
  exampleOutputWrap: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden'
  },
  exampleOutputHeader: {
    height: 30,
    backgroundColor: '#F1F5F9',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0'
  },
  browserDotsMini: {
    flexDirection: 'row',
    gap: 4
  },
  dotMini: {
    width: 7,
    height: 7,
    borderRadius: 3.5
  },
  exampleOutputLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.5
  },
  exampleWebviewBox: {
    height: 150,
    backgroundColor: '#FFFFFF'
  },
  exampleWebview: {
    flex: 1,
    backgroundColor: '#FFFFFF'
  },
  modalDoneBtn: {
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  modalDoneBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF'
  }
});
