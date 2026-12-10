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
import { CONTEXT_STAGES } from './contextCourseData';
import { fetchCanonicalCertificate, mapServerCourseProgressToStageIds } from '../../utils/aiCourseSync';

const FONT_FAMILY = Platform.OS === 'android' ? 'sans-serif' : 'System';
const FONT_FAMILY_MEDIUM = Platform.OS === 'android' ? 'sans-serif-medium' : 'System';

const CONTEXT_MODULE_LOGOS: Record<number, any> = {
  1: require('../../assets/module-logos/context_mod1.png'),
  2: require('../../assets/module-logos/context_mod2.png'),
  3: require('../../assets/module-logos/context_mod3.png'),
};

const MODULE_CARDS = [
  {
    id: 1,
    title: 'Module 1 — Foundations of Context',
    shortDesc: 'Master System Directives, Token Budgeting, Structured XML Tags & Memory Systems.',
    level: 'Beginner',
    lessonCount: 4,
    stageIds: [1, 2, 3, 4],
    icon: 'database'
  },
  {
    id: 2,
    title: 'Module 2 — Advanced Retrieval & Compression',
    shortDesc: 'Master Semantic Chunking, BM25 Hybrid Search, Context Pruning & Parent-Child Vector RAG.',
    level: 'Intermediate',
    lessonCount: 4,
    stageIds: [5, 6, 7, 8],
    icon: 'cpu'
  },
  {
    id: 3,
    title: 'Module 3 — Enterprise Context Architectures',
    shortDesc: 'Master Knowledge Graph RAG, Multi-Doc Synthesis, Defensive Context Security & RAG Metrics.',
    level: 'Advanced',
    lessonCount: 4,
    stageIds: [9, 10, 11, 12],
    icon: 'layers'
  }
];

export const ContextEngineeringScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { user } = useAuth();

  const currentUserId = user?._id || user?.id || null;
  const [completedStageIds, setCompletedStageIds] = useState<number[]>([]);
  const [activeStageId, setActiveStageId] = useState<number>(1);
  const [progressVerified, setProgressVerified] = useState<boolean>(false);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [selectedModuleId, setSelectedModuleId] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [certificateModalVisible, setCertificateModalVisible] = useState<boolean>(false);
  const [earnedCertificate, setEarnedCertificate] = useState<Certificate | null>(null);
  const [certificateLoading, setCertificateLoading] = useState<boolean>(false);
  const [certificateError, setCertificateError] = useState<string | null>(null);

  const activeUidRef = useRef<string | null>(currentUserId);
  const requestGenerationRef = useRef(0);
  activeUidRef.current = currentUserId;

  const storageKey = currentUserId ? `@crackwithai_context_progress_${currentUserId}` : null;

  useEffect(() => {
    requestGenerationRef.current += 1;
    setCompletedStageIds([]);
    setActiveStageId(1);
    setProgressVerified(false);
    setProgressError(null);
    setEarnedCertificate(null);
    setCertificateError(null);
    setCertificateLoading(false);
    setCertificateModalVisible(false);
  }, [currentUserId]);

  const loadProgress = useCallback(async () => {
    const requestUserId = currentUserId;
    const requestGen = ++requestGenerationRef.current;
    const isStale = () => activeUidRef.current !== requestUserId || requestGenerationRef.current !== requestGen;

    if (!requestUserId || !storageKey) {
      setCompletedStageIds([]);
      setActiveStageId(1);
      setProgressVerified(false);
      setProgressError(null);
      setRefreshing(false);
      return;
    }

    try {
      const [backendProgress, backendCourse] = await Promise.all([
        fullstackApi.getProgress('context-engineering'),
        fullstackApi.getCourse('context-engineering').catch(() => null),
      ]);

      if (isStale()) return;

      const mapped = mapServerCourseProgressToStageIds(backendCourse, backendProgress, CONTEXT_STAGES.length);
      if (!mapped.verified) {
        setCompletedStageIds([]);
        setActiveStageId(1);
        setProgressVerified(false);
        setProgressError(mapped.error || 'Unable to verify course progress. Tap Retry.');
        return;
      }

      const deduped = Array.from(new Set(mapped.stageIds));
      const nextUncompleted = CONTEXT_STAGES.find((s) => !deduped.includes(s.id));
      const nextActiveStageId = nextUncompleted
        ? nextUncompleted.id
        : deduped.length >= CONTEXT_STAGES.length
          ? CONTEXT_STAGES.length
          : 1;

      await storage.setItem(
        storageKey,
        JSON.stringify({
          completedStageIds: deduped,
          activeStageId: nextActiveStageId,
          updatedAt: new Date().toISOString(),
        })
      );

      if (isStale()) return;

      setCompletedStageIds(deduped);
      setActiveStageId(nextActiveStageId);
      setProgressVerified(true);
      setProgressError(null);
    } catch {
      if (!isStale()) {
        setCompletedStageIds([]);
        setActiveStageId(1);
        setProgressVerified(false);
        setProgressError('Could not reach the server to verify course progress. Tap Retry.');
      }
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

  const completedCount = completedStageIds.length;
  const totalStages = CONTEXT_STAGES.length;
  const isAllCompleted = completedCount >= totalStages;

  const handleOpenStage = (stageId: number) => {
    navigation.navigate('ContextStageDetail', { stageId });
  };

  const handleViewCertificate = async () => {
    if (certificateLoading) return;
    if (earnedCertificate) {
      setCertificateError(null);
      setCertificateModalVisible(true);
      return;
    }

    const requestUserId = currentUserId;
    const requestGen = requestGenerationRef.current;
    const isStale = () => activeUidRef.current !== requestUserId || requestGenerationRef.current !== requestGen;

    setCertificateLoading(true);
    setCertificateError(null);
    try {
      const certData = await fetchCanonicalCertificate(
        'context-engineering',
        'Context Engineering Mastery',
        user?.fullName || user?.name
      );
      if (isStale()) return;
      setEarnedCertificate(certData);
      setCertificateModalVisible(true);
    } catch (err: any) {
      if (isStale()) return;
      setCertificateError(
        err?.message || 'Unable to verify your certificate from the server. Tap Retry.'
      );
    } finally {
      if (!isStale()) {
        setCertificateLoading(false);
      }
    }
  };

  const selectedModule = MODULE_CARDS.find((m) => m.id === selectedModuleId);
  const moduleLessons = selectedModule
    ? CONTEXT_STAGES.filter((s) => selectedModule.stageIds.includes(s.id))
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
          {selectedModuleId === null ? 'Context Engineering' : selectedModule?.title || 'Module Lessons'}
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
            colors={['#0284C7']}
          />
        }
      >
        {progressError && (
          <View style={styles.syncErrorBanner}>
            <Text style={styles.syncErrorText}>{progressError}</Text>
            <TouchableOpacity onPress={() => void loadProgress()}>
              <Text style={styles.syncRetryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* VIEW 1: MODULE CARDS */}
        {selectedModuleId === null ? (
          <View style={styles.viewBlock}>
            {/* SECTION HEADING */}
            <Text style={styles.sectionHeaderTitle}>Context Modules</Text>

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
                            source={CONTEXT_MODULE_LOGOS[mod.id]}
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

              {progressVerified && isAllCompleted && (
                <>
                  <TouchableOpacity
                    style={[styles.certBtn, certificateLoading && { opacity: 0.7 }]}
                    activeOpacity={0.85}
                    disabled={certificateLoading}
                    onPress={handleViewCertificate}
                  >
                    <Icon name="award" size={18} color="#FFFFFF" />
                    <Text style={styles.certBtnText}>
                      {certificateLoading ? 'Verifying Certificate...' : 'View Official Certificate 🎉'}
                    </Text>
                  </TouchableOpacity>
                  {certificateError && (
                    <View style={styles.syncErrorBanner}>
                      <Text style={styles.syncErrorText}>{certificateError}</Text>
                      <TouchableOpacity onPress={handleViewCertificate}>
                        <Text style={styles.syncRetryText}>Retry</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </>
              )}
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
                const isActive = progressVerified && activeStageId === stg.id;
                const stageNumFormatted = stg.id < 10 ? `0${stg.id}` : `${stg.id}`;

                return (
                  <TouchableOpacity
                    key={`lesson-card-${stg.id}`}
                    style={[
                      styles.colorLessonCard,
                      isActive && { borderColor: '#0284C7', borderWidth: 2 }
                    ]}
                    activeOpacity={0.88}
                    onPress={() => handleOpenStage(stg.id)}
                  >
                    <View style={styles.cardInnerContent}>
                      <View style={styles.cardTopRow}>
                        <View style={styles.numBadgePill}>
                          <Text style={styles.numBadgeText}>LESSON {stageNumFormatted}</Text>
                        </View>
                        <View style={styles.diffBadge}>
                          <Text style={styles.diffBadgeText}>{stg.category}</Text>
                        </View>
                      </View>

                      <Text style={styles.stageTitleText}>{stg.title}</Text>
                      <Text style={styles.stageSubtitleText} numberOfLines={2}>
                        {stg.subtitle}
                      </Text>

                      <View style={styles.lessonCardBottomRow}>
                        <View
                          style={[
                            styles.statusPill,
                            isCompleted && { backgroundColor: '#10B981' },
                            isActive && !isCompleted && { backgroundColor: '#0284C7' }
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
                                (isCompleted || (isActive && !isCompleted)) && { color: '#FFFFFF' }
                              ]}
                            >
                              {!progressVerified ? 'Status Unverified' : isActive ? 'In Progress ⚡' : 'Read & Practice ▶'}
                            </Text>
                          )}
                        </View>
                        <Icon name="chevron-right" size={18} color="#0F172A" />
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
  modProgressText: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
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
    backgroundColor: '#0284C7',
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
    backgroundColor: '#E0F2FE',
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
    color: '#0369A1',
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
  syncErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  syncErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#991B1B',
  },
  syncRetryText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#991B1B',
    textDecorationLine: 'underline',
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
  },
});
