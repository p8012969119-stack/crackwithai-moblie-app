import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  StatusBar,
  Platform,
  Alert,
  Image
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../store/AuthContext';
import { storage } from '../../services/storage';
import { fullstackApi } from '../../api/fullstackApi';
import { Certificate } from '../../types';
import { Icon } from '../../components/Icon';
import { CertificateModal } from '../../components/CertificateModal';
import { VectorCheckmark, CompletedBadge } from '../../components/VectorCheckmark';
import { PROMPT_STAGES } from './promptCourseData';
import { fetchCanonicalCertificate, mapServerCourseProgressToStageIds } from '../../utils/aiCourseSync';

const FONT_FAMILY = Platform.OS === 'android' ? 'sans-serif' : 'System';
const FONT_FAMILY_MEDIUM = Platform.OS === 'android' ? 'sans-serif-medium' : 'System';

const PROMPT_MODULE_LOGOS: Record<number, any> = {
  1: require('../../assets/module-logos/prompt_mod1.png'),
  2: require('../../assets/module-logos/prompt_mod2.png'),
  3: require('../../assets/module-logos/prompt_mod3.png'),
};

const MODULE_CARDS = [
  {
    id: 1,
    title: 'Module 1 — Beginner Foundations',
    shortDesc: 'Master Personas, Style Constraints, Audience Adaptation & Markdown Tables.',
    level: 'Beginner',
    lessonCount: 4,
    stageIds: [1, 2, 3, 4],
    icon: 'code'
  },
  {
    id: 2,
    title: 'Module 2 — Intermediate Prompting',
    shortDesc: 'Master Few-Shot Examples, Content Summarization, Tone Modulation & Brainstorming.',
    level: 'Intermediate',
    lessonCount: 4,
    stageIds: [5, 6, 7, 8],
    icon: 'terminal'
  },
  {
    id: 3,
    title: 'Module 3 — Advanced Engineering',
    shortDesc: 'Master Chain-of-Thought Reasoning, Defensive Guardrails & Secure Code.',
    level: 'Advanced',
    lessonCount: 4,
    stageIds: [9, 10, 11, 12],
    icon: 'shield'
  }
];

export const PromptEngineeringScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { user } = useAuth();

  const [completedStageIds, setCompletedStageIds] = useState<number[]>([]);
  const [activeStageId, setActiveStageId] = useState<number>(1);
  const [progressVerified, setProgressVerified] = useState<boolean>(false);
  const [selectedModuleId, setSelectedModuleId] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [certificateModalVisible, setCertificateModalVisible] = useState<boolean>(false);
  const [earnedCertificate, setEarnedCertificate] = useState<Certificate | null>(null);
  const [certificateError, setCertificateError] = useState<string | null>(null);
  const [certificateLoading, setCertificateLoading] = useState<boolean>(false);
  const [progressError, setProgressError] = useState<string | null>(null);

  const currentUserId = user?._id || user?.id || null;
  const storageKey = currentUserId ? `@crackwithai_prompt_progress_${currentUserId}` : null;
  const activeUidRef = useRef<string | null>(currentUserId);
  const requestGenerationRef = useRef<number>(0);

  useEffect(() => {
    activeUidRef.current = currentUserId;
    requestGenerationRef.current += 1;
    setCompletedStageIds([]);
    setActiveStageId(1);
    setProgressVerified(false);
    setEarnedCertificate(null);
    setCertificateModalVisible(false);
    setCertificateError(null);
    setProgressError(null);
    setRefreshing(false);
  }, [currentUserId]);

  const loadProgress = useCallback(async () => {
    const expectedUid = currentUserId;
    const generation = ++requestGenerationRef.current;
    const isStale = () => activeUidRef.current !== expectedUid || requestGenerationRef.current !== generation;

    if (!expectedUid || !storageKey) {
      setCompletedStageIds([]);
      setActiveStageId(1);
      setProgressVerified(false);
      setProgressError(null);
      setRefreshing(false);
      return;
    }

    try {
      const [backendProgress, backendCourse] = await Promise.all([
        fullstackApi.getProgress('prompt-engineering'),
        fullstackApi.getCourse('prompt-engineering').catch(() => null),
      ]);
      if (isStale()) return;

      const mapped = mapServerCourseProgressToStageIds(backendCourse, backendProgress, PROMPT_STAGES.length);
      if (!mapped.verified) {
        setCompletedStageIds([]);
        setActiveStageId(1);
        setProgressVerified(false);
        setProgressError(mapped.error || 'Unable to reach server to refresh Prompt Engineering progress.');
        return;
      }

      const finalList = Array.from(new Set(mapped.stageIds));
      const nextUncompleted = PROMPT_STAGES.find((s) => !finalList.includes(s.id));
      const nextActiveStageId = nextUncompleted
        ? nextUncompleted.id
        : finalList.length >= PROMPT_STAGES.length
          ? PROMPT_STAGES.length
          : 1;

      await storage.setItem(storageKey, JSON.stringify({
        completedStageIds: finalList,
        activeStageId: nextActiveStageId,
        updatedAt: new Date().toISOString(),
      }));
      if (isStale()) return;

      setCompletedStageIds(finalList);
      setActiveStageId(nextActiveStageId);
      setProgressVerified(true);
      setProgressError(null);
    } catch {
      if (isStale()) return;
      setCompletedStageIds([]);
      setActiveStageId(1);
      setProgressVerified(false);
      setProgressError('Unable to reach server to refresh Prompt Engineering progress.');
    } finally {
      if (!isStale()) {
        setRefreshing(false);
      }
    }
  }, [currentUserId, storageKey]);

  useEffect(() => {
    loadProgress();
  }, [loadProgress]);

  useFocusEffect(
    useCallback(() => {
      loadProgress();
    }, [loadProgress])
  );

  const completedCount = progressVerified ? completedStageIds.length : 0;
  const totalStages = PROMPT_STAGES.length;
  const isAllCompleted = progressVerified && completedCount >= totalStages;

  const handleOpenStage = (stageId: number) => {
    if (!progressVerified && stageId > 1) {
      Alert.alert(
        'Progress Unverified',
        'Could not verify completed lessons from the server. Tap Retry first.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Retry', onPress: () => void loadProgress() },
        ]
      );
      return;
    }
    const isUnlocked = stageId === 1 || completedStageIds.includes(stageId - 1) || completedStageIds.includes(stageId);
    if (!isUnlocked) {
      Alert.alert(
        'Lesson Locked 🔒',
        `Please complete Lesson ${stageId - 1} (${PROMPT_STAGES[stageId - 2]?.title || ''}) before starting this lesson.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: `Go to Lesson ${stageId - 1}`, onPress: () => navigation.navigate('PromptStageDetail', { stageId: stageId - 1 }) }
        ]
      );
      return;
    }
    navigation.navigate('PromptStageDetail', { stageId });
  };

  const handleViewCertificate = async () => {
    const expectedUid = currentUserId;
    if (!expectedUid) return;
    if (earnedCertificate) {
      setCertificateModalVisible(true);
      return;
    }

    setCertificateLoading(true);
    setCertificateError(null);
    try {
      const certData = await fetchCanonicalCertificate(
        'prompt-engineering',
        'Prompt Engineering Mastery',
        user?.fullName || user?.name
      );
      if (activeUidRef.current !== expectedUid) return;
      setEarnedCertificate(certData);
      setCertificateModalVisible(true);
    } catch (err: any) {
      if (activeUidRef.current !== expectedUid) return;
      const msg = err?.message || 'Unable to load certificate from server. Please check your connection and retry.';
      setCertificateError(msg);
      Alert.alert('Certificate Unavailable', msg, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Retry', onPress: () => void handleViewCertificate() },
      ]);
    } finally {
      if (activeUidRef.current === expectedUid) {
        setCertificateLoading(false);
      }
    }
  };

  const selectedModule = MODULE_CARDS.find((m) => m.id === selectedModuleId);
  const moduleLessons = selectedModule
    ? PROMPT_STAGES.filter((s) => selectedModule.stageIds.includes(s.id))
    : [];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor="#F8FAFC" />

      {/* Top Header Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => (selectedModuleId === null ? navigation.goBack() : setSelectedModuleId(null))}
        >
          <Icon name="chevron-left" size={22} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle} numberOfLines={1}>
          {selectedModuleId === null ? 'Prompt Engineering' : selectedModule?.title || 'Module Lessons'}
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadProgress();
            }}
            colors={['#7C3AED']}
          />
        }
      >
        {/* VIEW 1: MODULE CARDS */}
        {selectedModuleId === null ? (
          <View style={styles.viewBlock}>
            {/* COURSE COMPLETION HERO BANNER */}
            {isAllCompleted && (
              <View style={styles.courseCompleteHeroCard}>
                <View style={styles.courseCompleteTopRow}>
                  <Text style={styles.courseCompleteTrophy}>🏆</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.courseCompleteTitle}>Course 100% Completed!</Text>
                    <Text style={styles.courseCompleteSubtitle}>All 12 Prompt Engineering Lessons Mastered</Text>
                  </View>
                </View>
                <TouchableOpacity
                  style={[styles.heroCertBtn, certificateLoading && { opacity: 0.7 }]}
                  activeOpacity={0.85}
                  disabled={certificateLoading}
                  onPress={handleViewCertificate}
                >
                  <Icon name="award" size={18} color="#FFFFFF" />
                  <Text style={styles.heroCertBtnText}>
                    {certificateLoading ? 'Loading Certificate...' : 'View Official Certificate 🎉'}
                  </Text>
                </TouchableOpacity>
                {certificateError && (
                  <View style={styles.inlineErrorBanner}>
                    <Text style={styles.inlineErrorText}>{certificateError}</Text>
                    <TouchableOpacity onPress={handleViewCertificate}>
                      <Text style={styles.inlineRetryText}>Retry</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}

            {progressError && (
              <View style={styles.inlineErrorBanner}>
                <Text style={styles.inlineErrorText}>{progressError}</Text>
                <TouchableOpacity onPress={() => void loadProgress()}>
                  <Text style={styles.inlineRetryText}>Retry</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* SECTION HEADING */}
            <View style={styles.sectionHeadingRow}>
              <Text style={styles.sectionHeaderTitle}>Prompt Modules</Text>
              <View style={styles.overallProgressPill}>
                <Text style={styles.overallProgressPillText}>
                  {progressVerified
                    ? `${completedCount}/${totalStages} Done (${Math.min(100, Math.round((completedCount / totalStages) * 100))}%)`
                    : 'Status unverified'}
                </Text>
              </View>
            </View>

            {/* COMPACT CLEAN MODULE CARDS */}
            <View style={styles.modulesStack}>
              {MODULE_CARDS.map((mod) => {
                const modCompleted = progressVerified
                  ? completedStageIds.filter(id => mod.stageIds.includes(id)).length
                  : 0;
                const isModDone = progressVerified && modCompleted >= mod.stageIds.length;

                return (
                  <TouchableOpacity
                    key={`module-card-${mod.id}`}
                    style={styles.cleanWhiteCard}
                    activeOpacity={0.88}
                    onPress={() => setSelectedModuleId(mod.id)}
                  >
                    <View style={styles.cardMainRow}>
                      <View style={styles.logoSquareContainer}>
                        {isModDone ? (
                          <CompletedBadge size={46} badgeColor="#10B981" />
                        ) : (
                          <Image
                            source={PROMPT_MODULE_LOGOS[mod.id]}
                            style={styles.moduleLogoImg}
                            resizeMode="contain"
                          />
                        )}
                      </View>

                      <View style={styles.cardCenterBlock}>
                        <Text style={styles.courseName}>{mod.title}</Text>
                        <Text style={styles.courseSubtext}>{mod.shortDesc}</Text>
                        <View style={styles.progressRow}>
                          <Text style={styles.modProgressText}>
                            {progressVerified
                              ? `${modCompleted} of ${mod.lessonCount} lessons completed`
                              : `0–${mod.lessonCount} lessons · Status unverified`}
                          </Text>
                          {isModDone && (
                            <VectorCheckmark size={13} color="#059669" strokeWidth={2.4} />
                          )}
                        </View>
                      </View>
                    </View>

                    <View style={styles.cardFooterRow}>
                      <TouchableOpacity
                        style={[styles.startBtnPill, isModDone && { backgroundColor: '#059669' }]}
                        activeOpacity={0.85}
                        onPress={() => setSelectedModuleId(mod.id)}
                      >
                        <Text style={styles.startBtnPillText}>{isModDone ? 'Review Module' : 'Explore Module'}</Text>
                        {isModDone ? (
                          <VectorCheckmark size={14} color="#FFFFFF" strokeWidth={2.5} />
                        ) : (
                          <Icon name="arrow-right" size={13} color="#FFFFFF" />
                        )}
                      </TouchableOpacity>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : (
          /* VIEW 2: LESSONS LIST FOR SELECTED MODULE */
          <View style={styles.viewBlock}>
            {selectedModule && (
              <View style={styles.moduleBannerHeaderCard}>
                <Text style={styles.modBannerTitle}>{selectedModule.title}</Text>
                <Text style={styles.modBannerDesc}>{selectedModule.shortDesc}</Text>
              </View>
            )}

            <Text style={styles.sectionHeaderTitle}>Module Lessons</Text>

            <View style={styles.lessonsStack}>
              {moduleLessons.map((stg) => {
                const isCompleted = progressVerified && completedStageIds.includes(stg.id);
                const isUnlocked = progressVerified
                  ? (stg.id === 1 || completedStageIds.includes(stg.id - 1) || isCompleted)
                  : stg.id === 1;
                const isActive = progressVerified && activeStageId === stg.id && isUnlocked;
                const stageNumFormatted = stg.id < 10 ? `0${stg.id}` : `${stg.id}`;

                return (
                  <TouchableOpacity
                    key={`lesson-card-${stg.id}`}
                    style={[
                      styles.colorLessonCard,
                      isActive && { borderColor: '#7C3AED', borderWidth: 2 },
                      !isUnlocked && { opacity: 0.65, backgroundColor: '#F8FAFC', borderColor: '#E2E8F0' }
                    ]}
                    activeOpacity={0.88}
                    onPress={() => handleOpenStage(stg.id)}
                  >
                    <View style={styles.cardInnerContent}>
                      <View style={styles.cardTopRow}>
                        <View style={[styles.numBadgePill, !isUnlocked && { backgroundColor: '#E2E8F0' }]}>
                          <Text style={[styles.numBadgeText, !isUnlocked && { color: '#64748B' }]}>
                            LESSON {stageNumFormatted}
                          </Text>
                        </View>
                        <View style={styles.diffBadge}>
                          <Text style={styles.diffBadgeText}>{stg.category}</Text>
                        </View>
                      </View>

                      <Text style={[styles.stageTitleText, !isUnlocked && { color: '#64748B' }]}>{stg.title}</Text>
                      <Text style={styles.stageSubtitleText} numberOfLines={2}>
                        {stg.subtitle}
                      </Text>

                      <View style={styles.lessonCardBottomRow}>
                        <View
                          style={[
                            styles.statusPill,
                            isCompleted && { backgroundColor: '#10B981' },
                            isActive && !isCompleted && { backgroundColor: '#7C3AED' },
                            !isUnlocked && { backgroundColor: '#E2E8F0' }
                          ]}
                        >
                          {isCompleted ? (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                              <Text style={[styles.statusPillText, { color: '#FFFFFF' }]}>Completed</Text>
                              <VectorCheckmark size={11} color="#FFFFFF" strokeWidth={2.4} />
                            </View>
                          ) : (
                            <Text
                              style={[
                                styles.statusPillText,
                                (isCompleted || (isActive && !isCompleted)) && { color: '#FFFFFF' },
                                !isUnlocked && { color: '#64748B' }
                              ]}
                            >
                              {!progressVerified
                                ? (stg.id === 1 ? 'Start Lesson ▶ (Unverified)' : 'Status Unverified')
                                : !isUnlocked
                                  ? `Locked 🔒 (Finish L${stg.id - 1})`
                                  : isActive
                                    ? 'In Progress ⚡'
                                    : 'Start Lesson ▶'}
                            </Text>
                          )}
                        </View>
                        {!isUnlocked ? (
                          <Icon name="lock" size={18} color="#94A3B8" />
                        ) : isCompleted ? (
                          <VectorCheckmark size={16} color="#10B981" strokeWidth={2.5} />
                        ) : (
                          <Icon name="chevron-right" size={18} color="#0F172A" />
                        )}
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>

      {earnedCertificate && (
        <CertificateModal
          visible={certificateModalVisible}
          certificate={earnedCertificate}
          onClose={() => setCertificateModalVisible(false)}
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
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0'
  },
  backButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: '#F1F5F9'
  },
  topBarTitle: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    flex: 1,
    textAlign: 'center'
  },
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: 16,
    paddingBottom: 60,
  },
  viewBlock: {
    gap: 12,
  },
  sectionHeaderTitle: {
    fontFamily: FONT_FAMILY,
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 4,
    marginBottom: 6
  },
  modulesStack: {
    gap: 14,
  },
  cleanWhiteCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2
  },
  cardMainRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14
  },
  logoSquareContainer: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center'
  },
  moduleLogoImg: {
    width: 46,
    height: 46,
    borderRadius: 13,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  cardCenterBlock: {
    flex: 1
  },
  courseName: {
    fontFamily: FONT_FAMILY,
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
    lineHeight: 22
  },
  courseSubtext: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 18
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F8FAFC'
  },
  startBtnPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#7C3AED',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  startBtnPillText: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 12.5,
    fontWeight: '800',
    color: '#FFFFFF'
  },
  certBtn: {
    marginTop: 10,
    backgroundColor: '#059669',
    borderRadius: 18,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  certBtnText: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  moduleBannerHeaderCard: {
    backgroundColor: '#EDE9FE',
    borderRadius: 18,
    padding: 16,
    marginBottom: 4,
  },
  modBannerTitle: {
    fontFamily: FONT_FAMILY,
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  modBannerDesc: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 13,
    color: '#5B21B6',
    lineHeight: 18,
  },
  lessonsStack: {
    gap: 12,
  },
  colorLessonCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    padding: 14,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardInnerContent: {
    flex: 1,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  numBadgePill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
  },
  numBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: 0.5,
  },
  diffBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  diffBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#475569',
  },
  stageTitleText: {
    fontFamily: FONT_FAMILY,
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 2,
  },
  stageSubtitleText: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 17,
  },
  lessonCardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F8FAFC',
  },
  statusPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
  },
  courseCompleteHeroCard: {
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
    borderWidth: 1.5,
    borderRadius: 20,
    padding: 18,
    marginBottom: 8,
    shadowColor: '#F59E0B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 3,
  },
  courseCompleteTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  courseCompleteTrophy: {
    fontSize: 34,
  },
  courseCompleteTitle: {
    fontFamily: FONT_FAMILY,
    fontSize: 18,
    fontWeight: '900',
    color: '#92400E',
  },
  courseCompleteSubtitle: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 13,
    color: '#B45309',
    marginTop: 2,
  },
  heroCertBtn: {
    backgroundColor: '#D97706',
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  heroCertBtnText: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  sectionHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    marginBottom: 6,
  },
  overallProgressPill: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  overallProgressPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#7C3AED',
  },
  modProgressText: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 11.5,
    color: '#7C3AED',
    marginTop: 6,
    fontWeight: '700',
  },
  inlineErrorBanner: {
    marginTop: 10,
    backgroundColor: '#FEE2E2',
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  inlineErrorText: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 12.5,
    color: '#991B1B',
    flex: 1,
    fontWeight: '600',
  },
  inlineRetryText: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 12.5,
    color: '#991B1B',
    fontWeight: '800',
    textDecorationLine: 'underline',
  },
});
