import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  StatusBar,
  Platform,
  Modal,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import Clipboard from '@react-native-clipboard/clipboard';
import { useAuth } from '../../store/AuthContext';
import { fullstackApi } from '../../api/fullstackApi';
import { storage } from '../../services/storage';
import { Icon } from '../../components/Icon';
import { Certificate } from '../../types';
import { CertificateModal } from '../../components/CertificateModal';
import { CourseCompletionStreakModal } from '../../components/learning/CourseCompletionStreakModal';
import { PROMPT_STAGES, PromptStage } from './promptCourseData';
import { PromptEvaluator, PromptEvaluationResult } from './PromptEvaluator';
import { isCanonicalObjectId } from '../../utils/courseNormalization';
import {
  fetchCanonicalCertificate,
  mapServerCourseProgressToStageIds,
  resolveStageCompletionStatus,
} from '../../utils/aiCourseSync';

const FONT_FAMILY = Platform.OS === 'android' ? undefined : 'System';

const QUICK_SNIPPETS = [
  { label: '[Role]', snippet: '[ROLE] You are an experienced senior software specialist.\n' },
  { label: '[Task]', snippet: '[TASK] Clearly define your target goal or transformation.\n' },
  { label: '[Context]', snippet: '[CONTEXT] The target audience is beginners with basic tech background.\n' },
  { label: '[Constraint]', snippet: '[CONSTRAINT] Keep response under 120 words. Use bullet points.\n' },
  { label: '[Format: JSON]', snippet: '[FORMAT] Return output formatted strictly as a JSON object.' },
];

export const PromptStageDetailScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user, refreshProfile } = useAuth();

  const stageIdParam = route.params?.stageId || 1;
  const [currentStageId, setCurrentStageId] = useState<number>(Number(stageIdParam));
  const [activeTab, setActiveTab] = useState<'learn' | 'practice'>('learn');
  const [promptText, setPromptText] = useState<string>('');
  const [testing, setTesting] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [evaluation, setEvaluation] = useState<PromptEvaluationResult | null>(null);
  const [showErrorCard, setShowErrorCard] = useState<boolean>(false);
  const [showReferenceModal, setShowReferenceModal] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submissionFeedback, setSubmissionFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [completedStageIds, setCompletedStageIds] = useState<number[]>([]);
  const [completionStatus, setCompletionStatus] = useState<'loading' | 'completed' | 'incomplete' | 'unknown'>('loading');
  const [canonicalLessonId, setCanonicalLessonId] = useState<string | null>(null);
  const [canonicalLessonSlug, setCanonicalLessonSlug] = useState<string | null>(null);
  const [canonicalLookupError, setCanonicalLookupError] = useState<string | null>(null);
  const [showStreakModal, setShowStreakModal] = useState<boolean>(false);
  const [showCertificateModal, setShowCertificateModal] = useState<boolean>(false);
  const [earnedCertificate, setEarnedCertificate] = useState<Certificate | null>(null);
  const [newStreak, setNewStreak] = useState<number>(0);

  const scrollViewRef = useRef<ScrollView>(null);
  const activeUidRef = useRef<string | null>(user?._id || user?.id || null);
  const requestGenerationRef = useRef<number>(0);

  const currentStage: PromptStage =
    PROMPT_STAGES.find((s) => s.id === currentStageId) || PROMPT_STAGES[0];

  useEffect(() => {
    const uid = user?._id || user?.id || null;
    activeUidRef.current = uid;
    requestGenerationRef.current += 1;
    setCompletedStageIds([]);
    setCompletionStatus('loading');
    setCanonicalLessonId(null);
    setCanonicalLessonSlug(null);
    setCanonicalLookupError(null);
    setEarnedCertificate(null);
    setShowCertificateModal(false);
    setShowStreakModal(false);
  }, [user?._id, user?.id, currentStageId]);

  const loadStageProgress = useCallback(async () => {
    const uid = user?._id || user?.id || null;
    const generation = ++requestGenerationRef.current;
    const isStale = () => activeUidRef.current !== uid || requestGenerationRef.current !== generation;

    if (!uid) {
      setCompletedStageIds([]);
      setCompletionStatus('unknown');
      setCanonicalLessonId(null);
      setCanonicalLessonSlug(null);
      setCanonicalLookupError(null);
      return;
    }

    setCompletionStatus('loading');

    try {
      const [backendProgress, backendCourse] = await Promise.all([
        fullstackApi.getProgress('prompt-engineering'),
        fullstackApi.getCourse('prompt-engineering').catch(() => null),
      ]);
      if (isStale()) return;

      const lookup = resolveStageCompletionStatus(backendCourse, backendProgress, currentStageId);
      if (lookup.resolved) {
        setCanonicalLessonId(lookup.resolved.lessonId);
        setCanonicalLessonSlug(lookup.resolved.slug || null);
      } else {
        setCanonicalLessonId(null);
        setCanonicalLessonSlug(null);
      }
      setCanonicalLookupError(lookup.error);
      setCompletionStatus(lookup.status);

      const mapped = mapServerCourseProgressToStageIds(backendCourse, backendProgress, PROMPT_STAGES.length);
      if (mapped.verified) {
        setCompletedStageIds(Array.from(new Set(mapped.stageIds)));
      } else {
        setCompletedStageIds([]);
      }
    } catch {
      if (isStale()) return;
      setCompletedStageIds([]);
      setCanonicalLessonId(null);
      setCanonicalLessonSlug(null);
      setCompletionStatus('unknown');
      setCanonicalLookupError('Could not reach the server to verify this lesson. Tap Retry when online.');
    }
  }, [user?._id, user?.id, currentStageId]);

  useEffect(() => {
    loadStageProgress();
  }, [loadStageProgress, currentStageId]);

  useEffect(() => {
    const initialText = currentStage.engineered_prompt || currentStage.starterCode || '';
    setPromptText(initialText);
    setEvaluation(null);
    setShowErrorCard(false);
    setSubmissionFeedback(null);
    setCopied(false);
    setActiveTab('learn');
    scrollViewRef.current?.scrollTo({ y: 0, animated: true });
  }, [currentStageId, currentStage]);

  const handleCopyPrompt = () => {
    if (currentStage?.engineered_prompt) {
      Clipboard.setString(currentStage.engineered_prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleInsertSnippet = (snippet: string) => {
    setPromptText(prev => {
      const trimmed = prev.trimEnd();
      return trimmed ? `${trimmed}\n${snippet}` : snippet;
    });
  };

  const handleCheckPrompt = async () => {
    if (!promptText.trim()) {
      setSubmissionFeedback({ type: 'error', message: 'Please write or edit your prompt before testing.' });
      return;
    }
    setTesting(true);
    try {
      const result = await PromptEvaluator.evaluatePrompt(promptText.trim(), currentStageId);
      setEvaluation(result);
      setShowErrorCard(true);
      setSubmissionFeedback(null);
    } finally {
      setTesting(false);
    }
  };

  const handleSubmitStage = async () => {
    const requestUid = user?._id || user?.id || null;
    const requestGen = requestGenerationRef.current;
    const isStale = () => activeUidRef.current !== requestUid || requestGenerationRef.current !== requestGen;

    if (!isCanonicalObjectId(canonicalLessonId)) {
      const msg = 'Could not verify the canonical lesson identifier from the server. Please tap Retry first.';
      setCanonicalLookupError(msg);
      setSubmissionFeedback({ type: 'error', message: msg });
      return;
    }

    if (!promptText.trim()) {
      setSubmissionFeedback({ type: 'error', message: 'Write your prompt in the editor before submitting.' });
      return;
    }
    setSubmitting(true);
    setSubmissionFeedback(null);

    try {
      const result = await PromptEvaluator.evaluatePrompt(promptText.trim(), currentStageId);
      if (isStale()) return;
      setEvaluation(result);
      setShowErrorCard(true);

      if (result.score < 50) {
        setSubmissionFeedback({
          type: 'error',
          message: 'Prompt quality score is too low. Review suggestions or tap Apply Suggested Improvement.'
        });
        setSubmitting(false);
        return;
      }

      const targetLessonId = canonicalLessonId!;
      const matchIds = canonicalLessonSlug ? [targetLessonId, canonicalLessonSlug] : [targetLessonId];

      // 1. Sync completion with server backend first (no false success on failure)
      const apiRes: any = await fullstackApi.completeLesson(
        targetLessonId,
        'prompt-engineering',
        promptText,
        matchIds
      );
      if (isStale()) return;

      // 2. Persist confirmed local state after server confirmation
      const updated = Array.from(new Set([...completedStageIds, currentStageId]));
      setCompletedStageIds(updated);
      setCompletionStatus('completed');

      if (requestUid) {
        const storageKey = `@crackwithai_prompt_progress_${requestUid}`;
        const nextId = Math.min(12, currentStageId + 1);
        await storage.setItem(storageKey, JSON.stringify({
          completedStageIds: updated,
          activeStageId: nextId,
          updatedAt: new Date().toISOString()
        }));
      }
      if (isStale()) return;

      if (refreshProfile) {
        void refreshProfile();
      }

      setSubmissionFeedback({
        type: 'success',
        message: `🎉 Lesson ${currentStageId} Completed! Score: ${result.score}%. Progress saved.`
      });

      // 3. CHECK FOR COMPLETE COURSE MASTERY (All 12 stages finished!)
      if (updated.length >= 12 || currentStageId === 12 || apiRes?.courseCompleted) {
        const serverStreak =
          typeof apiRes?.streak?.learningStreak === 'number'
            ? apiRes.streak.learningStreak
            : typeof apiRes?.streak?.current === 'number'
              ? apiRes.streak.current
              : typeof apiRes?.streak === 'number'
                ? apiRes.streak
                : (user?.learningStreak ?? user?.streak ?? 0);
        setNewStreak(serverStreak);

        // Fetch verified server certificate cleanly; never generate client-side placeholder certificates
        try {
          const certObj = await fetchCanonicalCertificate(
            'prompt-engineering',
            'Prompt Engineering Mastery',
            user?.fullName || user?.name
          );
          if (activeUidRef.current === (user?._id || user?.id || null)) {
            setEarnedCertificate(certObj);
          }
        } catch {
          if (activeUidRef.current === (user?._id || user?.id || null)) {
            setEarnedCertificate(null);
          }
        }

        // Trigger Streak Celebration Modal!
        setShowStreakModal(true);
      }
    } catch (err: any) {
      setSubmissionFeedback({
        type: 'error',
        message: err?.message || 'Failed to complete lesson. Please try again.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleApplyImprovement = () => {
    if (evaluation?.tryAdding) {
      const cleaned = evaluation.tryAdding.replace(/^"|"$/g, '');
      setPromptText(cleaned);
    }
  };

  const isCurrentCompleted = completionStatus === 'completed';
  const isFirstStage = currentStageId <= 1;
  const isLastStage = currentStageId >= 12;

  const themeColors =
    currentStage.difficulty === 'Beginner'
      ? { headerBg: '#DCFCE7', headerText: '#059669', cardBg: '#F0FDF4', border: '#A7F3D0' }
      : currentStage.difficulty === 'Intermediate'
      ? { headerBg: '#DBEAFE', headerText: '#1D4ED8', cardBg: '#EFF6FF', border: '#BFDBFE' }
      : { headerBg: '#EDE9FE', headerText: '#6D28D9', cardBg: '#F5F3FF', border: '#DDD6FE' };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

      {/* Top Header Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Icon name="chevron-left" size={24} color="#0F172A" />
        </TouchableOpacity>

        <View style={styles.topBarCenter}>
          <Text style={styles.topBarEyebrow}>LESSON {currentStageId} OF 12</Text>
          <Text style={styles.topBarTitle} numberOfLines={1}>
            {currentStage.title}
          </Text>
        </View>

        <View style={styles.topBarRight}>
          <View style={[styles.stageTagPill, { backgroundColor: themeColors.headerBg }]}>
            <Text style={[styles.stageTagPillText, { color: themeColors.headerText }]}>
              {currentStage.difficulty}
            </Text>
          </View>
        </View>
      </View>

      {/* Mode Segment Switcher (Learn vs Practice) */}
      <View style={styles.segmentContainer}>
        <TouchableOpacity
          style={[styles.segmentBtn, activeTab === 'learn' && styles.segmentBtnActive]}
          onPress={() => setActiveTab('learn')}
          activeOpacity={0.8}
        >
          <Icon name="book-open" size={15} color={activeTab === 'learn' ? '#5653FE' : '#64748B'} />
          <Text style={[styles.segmentBtnText, activeTab === 'learn' && styles.segmentBtnTextActive]}>
            1. Learn Technique
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.segmentBtn, activeTab === 'practice' && styles.segmentBtnActive]}
          onPress={() => setActiveTab('practice')}
          activeOpacity={0.8}
        >
          <Icon name="terminal" size={15} color={activeTab === 'practice' ? '#5653FE' : '#64748B'} />
          <Text style={[styles.segmentBtnText, activeTab === 'practice' && styles.segmentBtnTextActive]}>
            2. Practice & Test
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        ref={scrollViewRef}
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        {/* TAB 1: LEARN & COMPARE */}
        {activeTab === 'learn' && (
          <View style={styles.tabContentBlock}>
            {/* Lesson Overview Banner Card */}
            <View style={[styles.heroCard, { backgroundColor: themeColors.cardBg, borderColor: themeColors.border }]}>
              <View style={styles.heroHeaderRow}>
                <View style={[styles.heroTagBadge, { backgroundColor: themeColors.headerBg }]}>
                  <Text style={[styles.heroTagBadgeText, { color: themeColors.headerText }]}>
                    {currentStage.category}
                  </Text>
                </View>
                <Text style={styles.heroBadgeNum}>{currentStage.badge}</Text>
              </View>
              <Text style={styles.heroTitle}>{currentStage.title}</Text>
              <Text style={[styles.heroConceptText, { color: themeColors.headerText }]}>
                Concept: {currentStage.concept}
              </Text>
              <Text style={styles.heroDesc}>{currentStage.explanation}</Text>
            </View>

            {/* Step 1: User's Raw Idea (Vague Input) */}
            <View style={styles.stepHeaderRow}>
              <View style={styles.stepDotBadge}>
                <Text style={styles.stepDotBadgeText}>1</Text>
              </View>
              <Text style={styles.stepSectionTitle}>The Vague Input vs Engineered Prompt</Text>
            </View>

            <View style={styles.rawIdeaContainer}>
              <View style={styles.rawIdeaHeaderRow}>
                <Icon name="alert-circle" size={15} color="#E11D48" />
                <Text style={styles.rawIdeaHeaderTitle}>❌ BEFORE: VAGUE RAW IDEA</Text>
              </View>
              <Text style={styles.rawIdeaText}>"{currentStage.user_raw_idea}"</Text>
            </View>

            {/* Step 2: Engineered Perfect Prompt (Distinct Highlighted Code Card) */}
            <View style={styles.engineeredPromptCard}>
              <View style={styles.engineeredHeaderRow}>
                <Icon name="sparkles" size={15} color="#38BDF8" />
                <Text style={styles.engineeredHeaderTitle}>⚡ AFTER: ENGINEERED PERFECT PROMPT</Text>
              </View>
              <Text style={styles.engineeredPromptText}>{currentStage.engineered_prompt}</Text>
            </View>

            {/* Step 3: Large Thumb-Friendly Copy Prompt Button */}
            <TouchableOpacity
              style={[styles.copyBtn, copied && styles.copyBtnSuccess]}
              activeOpacity={0.85}
              onPress={handleCopyPrompt}
            >
              <Text style={styles.copyBtnText}>
                {copied ? 'Copied to Clipboard!' : 'Copy Prompt to Clipboard'}
              </Text>
            </TouchableOpacity>

            {/* Step 4: Why It Works Highlight Box */}
            <View style={styles.stepHeaderRow}>
              <View style={[styles.stepDotBadge, { backgroundColor: '#F59E0B' }]}>
                <Text style={styles.stepDotBadgeText}>2</Text>
              </View>
              <Text style={styles.stepSectionTitle}>Why This Technique Works</Text>
            </View>

            <View style={styles.whyItWorksCard}>
              <View style={styles.whyHeaderRow}>
                <Icon name="award" size={16} color="#D97706" />
                <Text style={styles.whyHeaderTitle}>EXPERT PRINCIPLE</Text>
              </View>
              <Text style={styles.whyText}>{currentStage.why_it_works}</Text>
            </View>

            {/* Switch to Practice CTA */}
            <TouchableOpacity
              style={styles.switchPracticeCta}
              activeOpacity={0.88}
              onPress={() => setActiveTab('practice')}
            >
              <Text style={styles.switchPracticeCtaText}>Ready to Practice? Switch to Live Test Space ➔</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* TAB 2: LIVE PRACTICE SPACE */}
        {activeTab === 'practice' && (
          <View style={styles.tabContentBlock}>
            <View style={styles.workspaceCard}>
              <View style={styles.workspaceHeaderRow}>
                <View style={styles.workspaceTitleRow}>
                  <Icon name="terminal" size={18} color="#5653FE" />
                  <Text style={styles.workspaceTitle}>Live Practice Workspace</Text>
                </View>
                <TouchableOpacity
                  onPress={() => setPromptText(currentStage.engineered_prompt)}
                  style={styles.resetBtn}
                >
                  <Text style={styles.resetBtnText}>Reset Prompt</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.workspaceSub}>
                Customize or test the engineered prompt below, then tap Check Prompt for instant AI structure & quality evaluation.
              </Text>

              {/* Quick Snippet Toolbar */}
              <View style={styles.snippetToolbarWrap}>
                <Text style={styles.snippetLabel}>Tap to insert snippet blocks:</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.snippetScroll}>
                  {QUICK_SNIPPETS.map((item, idx) => (
                    <TouchableOpacity
                      key={idx}
                      style={styles.snippetPill}
                      onPress={() => handleInsertSnippet(item.snippet)}
                    >
                      <Text style={styles.snippetPillText}>{item.label}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              {/* Text Area */}
              <View style={styles.editorBox}>
                <TextInput
                  style={styles.textInput}
                  multiline
                  value={promptText}
                  onChangeText={setPromptText}
                  placeholder="Write your prompt here..."
                  placeholderTextColor="#94A3B8"
                  autoCapitalize="none"
                  autoCorrect={false}
                  textAlignVertical="top"
                />
              </View>

              {canonicalLookupError && (
                <View style={[styles.bannerBox, styles.bannerError, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }]}>
                  <Text style={[styles.bannerText, { color: '#DC2626', flex: 1 }]}>{canonicalLookupError}</Text>
                  <TouchableOpacity onPress={() => void loadStageProgress()}>
                    <Text style={[styles.bannerText, { color: '#DC2626', textDecorationLine: 'underline', marginLeft: 10 }]}>Retry</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Action Control Buttons */}
              <View style={styles.actionButtonsRow}>
                <TouchableOpacity
                  style={styles.checkBtn}
                  activeOpacity={0.8}
                  onPress={handleCheckPrompt}
                  disabled={testing}
                >
                  {testing ? (
                    <ActivityIndicator size="small" color="#5653FE" />
                  ) : (
                    <Text style={styles.checkBtnText} numberOfLines={1}>Run AI Check</Text>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    (submitting || !isCanonicalObjectId(canonicalLessonId)) && { opacity: 0.65 },
                  ]}
                  activeOpacity={0.85}
                  disabled={submitting || !isCanonicalObjectId(canonicalLessonId)}
                  onPress={handleSubmitStage}
                >
                  {submitting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.submitBtnText} numberOfLines={1}>
                      {completionStatus === 'loading'
                        ? 'Verifying...'
                        : !isCanonicalObjectId(canonicalLessonId)
                          ? 'Unavailable'
                          : isCurrentCompleted
                            ? 'Completed ✓'
                            : 'Mark Complete'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>

              {/* Feedback Card */}
              {showErrorCard && evaluation && (
                <View style={[styles.evaluationCard, evaluation.isPassed ? styles.evalSuccess : styles.evalWarn]}>
                  <View style={styles.evalHeaderRow}>
                    <Icon
                      name={evaluation.isPassed ? 'check-circle' : 'alert-circle'}
                      size={16}
                      color={evaluation.isPassed ? '#059669' : '#DC2626'}
                    />
                    <Text style={[styles.evalTitle, { color: evaluation.isPassed ? '#059669' : '#DC2626' }]}>
                      {evaluation.isPassed ? `Score: ${evaluation.score}/100 — Excellent!` : `Score: ${evaluation.score}/100 — Needs Tuning`}
                    </Text>
                  </View>

                  {evaluation.whatWentWell?.length > 0 && (
                    <View style={{ marginTop: 8 }}>
                      <Text style={styles.evalSubheading}>✓ Strengths:</Text>
                      {evaluation.whatWentWell.map((w, idx) => (
                        <Text key={idx} style={styles.evalItemGood}>• {w}</Text>
                      ))}
                    </View>
                  )}

                  {evaluation.whatToImprove?.length > 0 && (
                    <View style={{ marginTop: 6 }}>
                      <Text style={styles.evalSubheadingWarn}>💡 Suggestions:</Text>
                      {evaluation.whatToImprove.map((imp, idx) => (
                        <Text key={idx} style={styles.evalItemWarn}>• {imp}</Text>
                      ))}
                    </View>
                  )}

                  {evaluation.tryAdding ? (
                    <TouchableOpacity style={styles.applyImproveBtn} onPress={handleApplyImprovement}>
                      <Icon name="refresh-cw" size={13} color="#5653FE" />
                      <Text style={styles.applyImproveBtnText}>Apply Suggested Improvement</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              )}

              {/* Feedback Banner */}
              {submissionFeedback && (
                <View style={[styles.bannerBox, submissionFeedback.type === 'success' ? styles.bannerSuccess : styles.bannerError]}>
                  <View style={styles.bannerRow}>
                    <Icon
                      name={submissionFeedback.type === 'success' ? 'check-circle' : 'alert-circle'}
                      size={18}
                      color={submissionFeedback.type === 'success' ? '#047857' : '#DC2626'}
                    />
                    <Text style={[styles.bannerText, { color: submissionFeedback.type === 'success' ? '#047857' : '#DC2626' }]}>
                      {submissionFeedback.message}
                    </Text>
                  </View>

                  {submissionFeedback.type === 'success' && (
                    currentStageId < 12 ? (
                      <TouchableOpacity
                        style={styles.continueNextBannerBtn}
                        activeOpacity={0.85}
                        onPress={() => setCurrentStageId(prev => Math.min(12, prev + 1))}
                      >
                        <Text style={styles.continueNextBannerBtnText}>Continue to Next Lesson ➔</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={[styles.continueNextBannerBtn, { backgroundColor: '#7C3AED' }]}
                        activeOpacity={0.85}
                        onPress={() => setShowStreakModal(true)}
                      >
                        <Text style={styles.continueNextBannerBtnText}>🏆 View Course Streak & Certificate 🎉</Text>
                      </TouchableOpacity>
                    )
                  )}
                </View>
              )}
            </View>
          </View>
        )}

        {/* Bottom Navigation Row */}
        <View style={styles.bottomNavRow}>
          {!isFirstStage ? (
            <TouchableOpacity
              style={styles.navSiblingBtn}
              onPress={() => setCurrentStageId(prev => Math.max(1, prev - 1))}
            >
              <Icon name="arrow-left" size={15} color="#64748B" />
              <Text style={styles.navSiblingText}>Previous Lesson</Text>
            </TouchableOpacity>
          ) : <View style={{ flex: 1 }} />}

          {!isLastStage ? (
            isCurrentCompleted ? (
              <TouchableOpacity
                style={styles.navNextBtn}
                onPress={() => setCurrentStageId(prev => Math.min(12, prev + 1))}
              >
                <Text style={styles.navNextText}>Next Lesson</Text>
                <Icon name="arrow-right" size={15} color="#FFFFFF" />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.navNextBtn, styles.navNextBtnLocked]}
                onPress={() => {
                  Alert.alert(
                    'Lesson Locked 🔒',
                    `Please submit and complete the practice task for Lesson ${currentStageId} before going to Lesson ${currentStageId + 1}.`,
                    [
                      { text: 'Practice Now', onPress: () => setActiveTab('practice') }
                    ]
                  );
                }}
              >
                <Text style={[styles.navNextText, styles.navNextTextLocked]}>Next Lesson</Text>
                <Icon name="lock" size={15} color="#94A3B8" />
              </TouchableOpacity>
            )
          ) : (
            <TouchableOpacity
              style={[
                styles.navNextBtn,
                { backgroundColor: isCurrentCompleted ? '#059669' : '#94A3B8' }
              ]}
              onPress={() => {
                if (!isCurrentCompleted) {
                  Alert.alert(
                    'Complete Final Lesson 🔒',
                    'Please submit and complete this final lesson to claim your Certificate & Course Streak!',
                    [{ text: 'Practice Now', onPress: () => setActiveTab('practice') }]
                  );
                } else {
                  setShowStreakModal(true);
                }
              }}
            >
              <Text style={styles.navNextText}>
                {isCurrentCompleted ? 'Claim Certificate 🎓' : 'Finish Course 🔒'}
              </Text>
              <Icon name={isCurrentCompleted ? 'award' : 'lock'} size={15} color="#FFFFFF" />
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      {/* Reference Modal */}
      <Modal
        visible={showReferenceModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowReferenceModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reference Prompt & Expected AI Output</Text>
              <TouchableOpacity onPress={() => setShowReferenceModal(false)}>
                <Icon name="x" size={20} color="#64748B" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
              <Text style={styles.modalSub}>Reference Prompt:</Text>
              <View style={styles.codeSnippetBox}>
                <Text style={styles.codeText}>{currentStage.engineered_prompt}</Text>
              </View>

              <Text style={styles.modalSub}>Expected Output:</Text>
              <View style={[styles.codeSnippetBox, { backgroundColor: '#F8FAFC' }]}>
                <Text style={styles.codeText}>{currentStage.practiceTask?.expectedOutput}</Text>
              </View>
            </ScrollView>
            <TouchableOpacity
              style={styles.modalCloseDoneBtn}
              onPress={() => setShowReferenceModal(false)}
            >
              <Text style={styles.modalCloseDoneText}>Close Reference</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Course Completion Streak Modal */}
      <CourseCompletionStreakModal
        visible={showStreakModal}
        courseTitle="Prompt Engineering Mastery"
        newStreak={newStreak}
        onViewCertificate={() => {
          setShowStreakModal(false);
          setShowCertificateModal(true);
        }}
        onClose={() => setShowStreakModal(false)}
        nextCourseTitle="Context Engineering"
        onNextCourse={() => {
          setShowStreakModal(false);
          navigation.navigate('HtmlCourse', { tech: 'context-engineering' });
        }}
      />

      {/* Official Certificate Modal */}
      {earnedCertificate && (
        <CertificateModal
          visible={showCertificateModal}
          certificate={earnedCertificate}
          onClose={() => setShowCertificateModal(false)}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarCenter: {
    alignItems: 'center',
    flex: 1,
  },
  topBarEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    color: '#5653FE',
    letterSpacing: 1,
  },
  topBarTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  topBarRight: {
    alignItems: 'flex-end',
  },
  stageTagPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  stageTagPillText: {
    fontSize: 11,
    fontWeight: '800',
  },

  /* Segment Switcher Bar */
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  segmentBtnActive: {
    backgroundColor: '#EEEDFF',
    borderWidth: 1,
    borderColor: '#C7C5FF',
  },
  segmentBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  segmentBtnTextActive: {
    color: '#5653FE',
    fontWeight: '800',
  },

  container: {
    flex: 1,
  },
  contentContainer: {
    padding: 16,
    paddingBottom: 50,
  },
  tabContentBlock: {
    gap: 14,
  },
  heroCard: {
    borderRadius: 18,
    padding: 18,
    borderWidth: 1.5,
    marginBottom: 4,
  },
  heroHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  heroTagBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  heroTagBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  heroBadgeNum: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  heroConceptText: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 8,
  },
  heroDesc: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 19,
  },

  /* Step Header Row */
  stepHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    marginBottom: 2,
  },
  stepDotBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#5653FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  stepSectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },

  /* 1. User Raw Idea Card */
  rawIdeaContainer: {
    backgroundColor: '#FFF1F2',
    borderColor: '#FECDD3',
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 16,
  },
  rawIdeaHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  rawIdeaHeaderTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#E11D48',
    letterSpacing: 0.8,
  },
  rawIdeaText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#9F1239',
    fontStyle: 'italic',
    lineHeight: 20,
  },

  /* 2. Engineered Prompt Card */
  engineeredPromptCard: {
    backgroundColor: '#0F172A',
    borderColor: '#1E293B',
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 18,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  engineeredHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  engineeredHeaderTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#38BDF8',
    letterSpacing: 1,
  },
  engineeredPromptText: {
    fontSize: 13.5,
    fontWeight: '500',
    color: '#F8FAFC',
    lineHeight: 21,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },

  /* 3. Large Thumb-Friendly Copy Prompt Button */
  copyBtn: {
    backgroundColor: '#5653FE',
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    shadowColor: '#5653FE',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  copyBtnSuccess: {
    backgroundColor: '#059669',
  },
  copyBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },

  /* 4. Why It Works Card */
  whyItWorksCard: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 16,
  },
  whyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  whyHeaderTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#D97706',
    letterSpacing: 0.8,
  },
  whyText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#78350F',
    lineHeight: 20,
  },

  /* Switch Practice CTA */
  switchPracticeCta: {
    backgroundColor: '#EEEDFF',
    borderWidth: 1.5,
    borderColor: '#5653FE',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  switchPracticeCtaText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#5653FE',
  },

  /* 5. Workspace Card */
  workspaceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#5653FE',
  },
  workspaceHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  workspaceTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  workspaceTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  workspaceSub: {
    fontSize: 12,
    color: '#64748B',
    marginBottom: 12,
    lineHeight: 17,
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  resetBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  snippetToolbarWrap: {
    marginBottom: 10,
  },
  snippetLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    marginBottom: 6,
  },
  snippetScroll: {
    gap: 8,
  },
  snippetPill: {
    backgroundColor: '#EEEDFF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  snippetPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#5653FE',
  },
  editorBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    padding: 12,
    minHeight: 130,
    marginBottom: 14,
  },
  textInput: {
    fontSize: 13,
    color: '#0F172A',
    lineHeight: 19,
    fontFamily: FONT_FAMILY,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  checkBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EEEDFF',
    borderWidth: 1,
    borderColor: '#C7C5FF',
    borderRadius: 12,
    paddingVertical: 14,
  },
  checkBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#5653FE',
  },
  submitBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#5653FE',
    borderRadius: 12,
    paddingVertical: 14,
  },
  submitBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  evaluationCard: {
    marginTop: 14,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
  },
  evalSuccess: {
    backgroundColor: '#F0FDF4',
    borderColor: '#A7F3D0',
  },
  evalWarn: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FDE68A',
  },
  evalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  evalTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  evalSubheading: {
    fontSize: 12,
    fontWeight: '700',
    color: '#059669',
  },
  evalSubheadingWarn: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
  },
  evalItemGood: {
    fontSize: 12,
    color: '#065F46',
    marginLeft: 8,
    marginTop: 2,
  },
  evalItemWarn: {
    fontSize: 12,
    color: '#92400E',
    marginLeft: 8,
    marginTop: 2,
  },
  applyImproveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    backgroundColor: '#EEEDFF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  applyImproveBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#5653FE',
  },
  bannerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    padding: 12,
    borderRadius: 10,
  },
  bannerSuccess: {
    backgroundColor: '#DCFCE7',
  },
  bannerError: {
    backgroundColor: '#FEE2E2',
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  continueNextBannerBtn: {
    backgroundColor: '#059669',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  continueNextBannerBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  navNextBtnLocked: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  navNextTextLocked: {
    color: '#94A3B8',
  },
  bannerText: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  bottomNavRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 18,
  },
  navSiblingBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingVertical: 14,
  },
  navSiblingText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
  },
  navNextBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0F172A',
    borderRadius: 12,
    paddingVertical: 14,
  },
  navNextText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalBody: {
    marginBottom: 16,
  },
  modalSub: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
    marginTop: 6,
  },
  codeSnippetBox: {
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
  },
  codeText: {
    fontSize: 12,
    color: '#0F172A',
    lineHeight: 18,
    fontFamily: FONT_FAMILY,
  },
  modalCloseDoneBtn: {
    backgroundColor: '#5653FE',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  modalCloseDoneText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  }
});
