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
import { AI_AUTOMATION_MODULES, AI_AUTOMATION_STAGES } from './aiAutomationCourseData';
import { fetchCanonicalCertificate, mapServerCourseProgressToStageIds } from '../../utils/aiCourseSync';

const FONT_FAMILY = Platform.OS === 'android' ? 'sans-serif' : 'System';
const FONT_FAMILY_MEDIUM = Platform.OS === 'android' ? 'sans-serif-medium' : 'System';

const AUTOMATION_MODULE_LOGOS: Record<number, any> = {
  1: require('../../assets/module-logos/automation_mod1.png'),
  2: require('../../assets/module-logos/automation_mod2.png'),
  3: require('../../assets/module-logos/automation_mod3.png'),
  4: require('../../assets/module-logos/automation_mod4.png'),
  5: require('../../assets/module-logos/automation_mod5.png'),
  6: require('../../assets/module-logos/automation_mod6.png'),
  7: require('../../assets/module-logos/automation_mod7.png'),
};

export const AIAutomationScreen: React.FC = () => {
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

  const storageKey = currentUserId ? `@crackwithai_automation_progress_${currentUserId}` : null;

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
        fullstackApi.getProgress('ai-automation'),
        fullstackApi.getCourse('ai-automation').catch(() => null),
      ]);

      if (isStale()) return;

      const mapped = mapServerCourseProgressToStageIds(
        backendCourse,
        backendProgress,
        AI_AUTOMATION_STAGES.length
      );
      if (!mapped.verified) {
        setCompletedStageIds([]);
        setActiveStageId(1);
        setProgressVerified(false);
        setProgressError(mapped.error || 'Unable to verify course progress. Tap Retry.');
        return;
      }

      const deduped = Array.from(new Set(mapped.stageIds));
      const nextUncompleted = AI_AUTOMATION_STAGES.find((s) => !deduped.includes(s.id));
      const nextActiveStageId = nextUncompleted
        ? nextUncompleted.id
        : deduped.length >= AI_AUTOMATION_STAGES.length
          ? AI_AUTOMATION_STAGES.length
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
  const totalStages = AI_AUTOMATION_STAGES.length;
  const isAllCompleted = completedCount >= totalStages;

  const handleOpenStage = (stageId: number) => {
    navigation.navigate('AIAutomationStageDetail', { stageId });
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
        'ai-automation',
        'AI Automation Mastery',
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

  const selectedModule = AI_AUTOMATION_MODULES.find((m) => m.id === selectedModuleId);
  const moduleLessons = selectedModule
    ? AI_AUTOMATION_STAGES.filter((s) => selectedModule.stageIds.includes(s.id))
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
          {selectedModuleId === null ? 'AI Automation' : selectedModule?.title || 'Module Lessons'}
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
            colors={['#10B981']}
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
            <Text style={styles.sectionHeaderTitle}>Automation Modules</Text>

            {/* COMPACT CLEAN MODULE CARDS */}
            <View style={styles.modulesStack}>
              {AI_AUTOMATION_MODULES.map((mod) => {
                const modCompleted = progressVerified
                  ? completedStageIds.filter((id) => mod.stageIds.includes(id)).length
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
                            source={AUTOMATION_MODULE_LOGOS[mod.id]}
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
                              ? `${modCompleted} of ${mod.stageIds.length} lessons completed`
                              : `0–${mod.stageIds.length} lessons · Status unverified`}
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
                        <Text style={styles.startBtnPillText}>
                          {isModDone ? 'Review Module' : 'Explore Module'}
                        </Text>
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
                      isActive && { borderColor: '#10B981', borderWidth: 2 }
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
                            isActive && !isCompleted && { backgroundColor: '#059669' }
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
    backgroundColor: '#F8FAFC'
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
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9'
  },
  topBarTitle: {
    flex: 1,
    fontSize: 18,
    fontFamily: FONT_FAMILY_MEDIUM,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center'
  },
  container: {
    flex: 1
  },
  contentContainer: {
    padding: 16,
    paddingBottom: 32
  },
  viewBlock: {
    flex: 1
  },
  sectionHeaderTitle: {
    fontSize: 20,
    fontFamily: FONT_FAMILY_MEDIUM,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 4,
    marginBottom: 10
  },
  modulesStack: {
    gap: 14
  },
  cleanWhiteCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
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
    borderRadius: 13
  },
  cardCenterBlock: {
    flex: 1
  },
  courseName: {
    fontSize: 16,
    fontFamily: FONT_FAMILY_MEDIUM,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
    lineHeight: 22
  },
  courseSubtext: {
    fontSize: 12.5,
    fontFamily: FONT_FAMILY,
    color: '#64748B',
    lineHeight: 18
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4
  },
  modProgressText: {
    fontSize: 12,
    fontFamily: FONT_FAMILY_MEDIUM,
    color: '#059669',
    fontWeight: '700'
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
    backgroundColor: '#10B981',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  startBtnPillText: {
    fontSize: 12.5,
    fontFamily: FONT_FAMILY_MEDIUM,
    fontWeight: '800',
    color: '#FFFFFF'
  },
  certBtn: {
    backgroundColor: '#059669',
    borderRadius: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8
  },
  certBtnText: {
    fontSize: 15,
    fontFamily: FONT_FAMILY_MEDIUM,
    color: '#FFFFFF'
  },
  moduleBannerHeaderCard: {
    backgroundColor: '#059669',
    borderRadius: 14,
    padding: 16,
    marginBottom: 16
  },
  modBannerTitle: {
    fontSize: 17,
    fontFamily: FONT_FAMILY_MEDIUM,
    color: '#FFFFFF',
    marginBottom: 4
  },
  modBannerDesc: {
    fontSize: 13,
    fontFamily: FONT_FAMILY,
    color: '#D1FAE5'
  },
  lessonsStack: {
    gap: 12
  },
  colorLessonCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10
  },
  cardInnerContent: {
    flex: 1
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8
  },
  numBadgePill: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6
  },
  numBadgeText: {
    fontSize: 10,
    fontFamily: FONT_FAMILY_MEDIUM,
    color: '#065F46'
  },
  diffBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6
  },
  diffBadgeText: {
    fontSize: 11,
    fontFamily: FONT_FAMILY,
    color: '#475569'
  },
  stageTitleText: {
    fontSize: 15,
    fontFamily: FONT_FAMILY_MEDIUM,
    color: '#0F172A',
    marginBottom: 4
  },
  stageSubtitleText: {
    fontSize: 13,
    fontFamily: FONT_FAMILY,
    color: '#64748B',
    marginBottom: 12
  },
  lessonCardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  statusPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12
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
    fontSize: 12,
    fontFamily: FONT_FAMILY_MEDIUM,
    color: '#475569'
  }
});
