import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  Image,
  ImageSourcePropType,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Tts from 'react-native-tts';
import { aiApi } from '../../api/aiApi';
import { useSpeechToText } from '../../hooks/useSpeechToText';
import { useAuth } from '../../store/AuthContext';
import { copyToClipboard } from '../../utils/clipboard';
import { downloadCodeFile } from '../../utils/codeFileExport';
import {
  TOOL_THEME,
  ToolBottomInputBar,
  ToolTopBar,
} from './AiToolChrome';

const ICON_WAVEFORM: ImageSourcePropType = require('../../assets/glass-icons/voice_waveform.png');
const ICON_SPEED: ImageSourcePropType = require('../../assets/glass-icons/voice_speed.png');
const ICON_PLAY: ImageSourcePropType = require('../../assets/glass-icons/voice_play.png');
const ICON_PAUSE: ImageSourcePropType = require('../../assets/glass-icons/voice_pause.png');

const VOICES = [
  { id: 'kore', name: 'Kore', label: 'Female', pitch: 1.0, rate: 0.50 },
  { id: 'fenrir', name: 'Fenrir', label: 'Male', pitch: 0.85, rate: 0.48 },
  { id: 'zephyr', name: 'Zephyr', label: 'Female Soft', pitch: 1.15, rate: 0.52 },
  { id: 'puck', name: 'Puck', label: 'Male Dynamic', pitch: 0.95, rate: 0.55 },
];

const SPEEDS = [
  { id: '0.8', label: '0.8x Slow', shortLabel: '0.8x', rate: 0.40 },
  { id: '1.0', label: '1.0x Normal', shortLabel: '1.0x', rate: 0.50 },
  { id: '1.2', label: '1.2x Fast', shortLabel: '1.2x', rate: 0.60 },
];

const SCRIPT_IDEAS = [
  'Welcome to CrackWithAI. Today we will master modern software architecture in ten minutes.',
  'Great work finishing the module! Your persistence is turning complex ideas into real products.',
  'Attention team: our sprint demo begins at 3 PM sharp. Please prepare your updates.',
];

const WAVE_BAR_HEIGHTS = [12, 22, 30, 18, 34, 24, 16, 28, 20, 14];

export const AIVoiceGeneratorScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const scrollViewRef = useRef<ScrollView>(null);
  const { user } = useAuth();

  const [script, setScript] = useState('');
  const [selectedVoice, setSelectedVoice] = useState(VOICES[0]);
  const [selectedSpeed, setSelectedSpeed] = useState('1.0');
  const [generating, setGenerating] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [speedModalOpen, setSpeedModalOpen] = useState(false);
  const [ideasModalOpen, setIdeasModalOpen] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [generatedVoice, setGeneratedVoice] = useState<{
    script: string;
    voice: string;
    speed: string;
  } | null>(null);

  const firstName = useMemo(() => {
    const raw = String(user?.fullName || user?.name || 'Creator').trim();
    return raw.split(/\s+/)[0] || 'Creator';
  }, [user?.fullName, user?.name]);

  // Real Speech-To-Text hook
  const { isListening, toggleListening, stopListening } = useSpeechToText({
    getCurrentText: () => script,
    onTextReceived: (text) => setScript(text),
  });

  const handleGoBack = () => {
    stopListening();
    try {
      Tts.stop();
    } catch {}
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('MainTabs', { screen: 'ToolsTab' });
    }
  };

  useEffect(() => {
    const onBackPress = () => {
      if (voiceModalOpen || speedModalOpen || ideasModalOpen) {
        setVoiceModalOpen(false);
        setSpeedModalOpen(false);
        setIdeasModalOpen(false);
        return true;
      }
      handleGoBack();
      return true;
    };
    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, [navigation, voiceModalOpen, speedModalOpen, ideasModalOpen]);

  useEffect(() => {
    try {
      Tts.setDefaultRate(0.5);
      Tts.setDefaultPitch(1.0);
      Tts.addEventListener('tts-finish', () => setIsPlaying(false));
      Tts.addEventListener('tts-cancel', () => setIsPlaying(false));
    } catch {}

    return () => {
      try {
        Tts.stop();
      } catch {}
    };
  }, []);

  useEffect(() => {
    if (generatedVoice) {
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 150);
    }
  }, [generatedVoice]);

  const playSpeech = (textToSpeak: string) => {
    try {
      Tts.stop();
      setIsPlaying(true);
      const speedObj = SPEEDS.find((s) => s.id === selectedSpeed) || SPEEDS[1];
      Tts.setDefaultPitch(selectedVoice.pitch);
      Tts.setDefaultRate(speedObj.rate);
      Tts.speak(textToSpeak);
    } catch (e) {
      console.warn('TTS playback error', e);
      setIsPlaying(false);
    }
  };

  const stopSpeech = () => {
    try {
      Tts.stop();
    } catch {}
    setIsPlaying(false);
  };

  const handleGenerateVoice = async () => {
    stopListening();
    const cleanScript = script.trim();
    if (!cleanScript) {
      Alert.alert('Input Required', 'Please enter script text below or tap the mic icon to speak.');
      return;
    }

    setGenerating(true);
    setGeneratedVoice(null);

    const speedVal = parseFloat(selectedSpeed) || 1.0;
    const output = {
      script: cleanScript,
      voice: selectedVoice.name,
      speed: `${selectedSpeed}x`,
    };

    setGeneratedVoice(output);
    playSpeech(cleanScript);
    setGenerating(false);

    // Background server audio persistence without blocking user playback
    void aiApi.generateVoice({
      script: cleanScript,
      voice: selectedVoice.name,
      speed: speedVal,
    }).catch(() => {});
  };

  const activeSpeedObj = SPEEDS.find((s) => s.id === selectedSpeed) || SPEEDS[1];

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      <ToolTopBar
        title="AI Voice Studio"
        onBack={handleGoBack}
        onReset={() => {
          stopListening();
          stopSpeech();
          setScript('');
          setGeneratedVoice(null);
        }}
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollViewRef}
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* GREETING CARD */}
          <View style={styles.greetingCard}>
            <Text style={styles.greetingHello}>
              Hello, <Text style={styles.greetingAccent}>{firstName}</Text>
            </Text>
            <Text style={styles.greetingSub}>
              Choose voice profile & speed, then speak or type your script below.
            </Text>
          </View>

          {/* 2-COLUMN WHITE STUDIO CONTROLS */}
          <View style={styles.bentoRow}>
            <TouchableOpacity
              style={styles.studioCard}
              onPress={() => setVoiceModalOpen(true)}
              activeOpacity={0.85}
            >
              <View style={styles.cardTopRow}>
                <Text style={styles.cardTitle}>Voice Model</Text>
                <View style={styles.cardIconBadge}>
                  <Image source={ICON_WAVEFORM} style={styles.cardIconViolet} resizeMode="contain" />
                </View>
              </View>

              <Text style={styles.cardBigText}>{selectedVoice.name}</Text>

              <View style={styles.chipTag}>
                <Text style={styles.chipTagText}>{selectedVoice.label}</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.studioCard}
              onPress={() => setSpeedModalOpen(true)}
              activeOpacity={0.85}
            >
              <View style={styles.cardTopRow}>
                <Text style={styles.cardTitle}>Tempo Speed</Text>
                <View style={styles.cardIconBadge}>
                  <Image source={ICON_SPEED} style={styles.cardIconViolet} resizeMode="contain" />
                </View>
              </View>

              <Text style={styles.cardBigText}>{activeSpeedObj.shortLabel}</Text>

              <View style={styles.chipTag}>
                <Text style={styles.chipTagText}>{activeSpeedObj.label}</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* SAMPLE SCRIPTS WHEN IDLE */}
          {!generatedVoice && (
            <View style={styles.emptyStageBox}>
              <Text style={styles.quickTitle}>Try a sample script or use Voice Input</Text>
              <View style={styles.ideaList}>
                {SCRIPT_IDEAS.map((sample) => (
                  <TouchableOpacity
                    key={sample}
                    style={styles.ideaChip}
                    onPress={() => setScript(sample)}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.ideaChipText} numberOfLines={2}>
                      {sample}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {/* GENERATED VOICE PLAYER CARD */}
          {generatedVoice && (
            <View style={styles.resultCard}>
              <View style={styles.resultTopRow}>
                <View style={styles.voiceMetaPill}>
                  <View style={[styles.liveAudioDot, isPlaying && styles.liveAudioDotActive]} />
                  <Text style={styles.voiceMetaText}>
                    {generatedVoice.voice} · {generatedVoice.speed}
                  </Text>
                </View>

                <Text style={styles.statusTag}>
                  {isPlaying ? 'Speaking...' : 'Ready'}
                </Text>
              </View>

              {/* VIOLET WAVEFORM VISUALIZER */}
              <View style={styles.waveBarsRow}>
                {WAVE_BAR_HEIGHTS.map((barH, idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.waveBar,
                      { height: isPlaying ? barH + ((idx % 2) * 8) : Math.max(8, barH * 0.55) },
                      isPlaying && styles.waveBarActive,
                    ]}
                  />
                ))}
              </View>

              <Text style={styles.scriptText} selectable>
                {generatedVoice.script}
              </Text>

              <View style={styles.resultActionsRow}>
                <TouchableOpacity
                  style={[styles.playToggleBtn, isPlaying && styles.pauseToggleBtn]}
                  onPress={isPlaying ? stopSpeech : () => playSpeech(generatedVoice.script)}
                  activeOpacity={0.85}
                >
                  <Image
                    source={isPlaying ? ICON_PAUSE : ICON_PLAY}
                    style={styles.playIconWhite}
                    resizeMode="contain"
                  />
                  <Text style={styles.playTextWhite}>
                    {isPlaying ? 'Pause' : 'Play'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.secondaryActionBtn}
                  onPress={() => {
                    copyToClipboard(generatedVoice.script, 'Script');
                    setCopiedScript(true);
                    setTimeout(() => setCopiedScript(false), 1800);
                  }}
                  activeOpacity={0.82}
                >
                  <Text style={styles.secondaryActionText}>
                    {copiedScript ? '✓ Copied' : 'Copy'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.secondaryActionBtn}
                  onPress={async () => {
                    try {
                      const saved = await downloadCodeFile({
                        code: generatedVoice.script,
                        fileName: `voice_script_${Date.now()}.txt`,
                        mimeType: 'text/plain',
                        fallbackExt: 'txt',
                      });
                      if (saved.savedToDevice) {
                        Alert.alert('Script Saved', `Saved to ${saved.locationLabel}`);
                      }
                    } catch {}
                  }}
                  activeOpacity={0.82}
                >
                  <Text style={styles.secondaryActionText}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </ScrollView>

        {/* UNIFIED BOTTOM FLOATING WHITE/VIOLET INPUT BAR WITH MIC LOGO */}
        <ToolBottomInputBar
          value={script}
          onChangeText={setScript}
          placeholder="Enter script to speak..."
          isListening={isListening}
          onToggleListening={toggleListening}
          onSubmit={handleGenerateVoice}
          loading={generating}
          onPressPlus={() => setIdeasModalOpen(true)}
          submitIcon={ICON_WAVEFORM}
          maxLength={1000}
          bottomInset={insets.bottom}
        />
      </KeyboardAvoidingView>

      {/* VOICE PICKER MODAL */}
      <Modal
        visible={voiceModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setVoiceModalOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setVoiceModalOpen(false)}>
          <Pressable style={[styles.sheetCard, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Select Voice Profile</Text>
            {VOICES.map((v) => {
              const active = v.id === selectedVoice.id;
              return (
                <TouchableOpacity
                  key={v.id}
                  style={[styles.sheetOptionRow, active && styles.sheetOptionRowActive]}
                  onPress={() => {
                    setSelectedVoice(v);
                    setVoiceModalOpen(false);
                  }}
                >
                  <Image source={ICON_WAVEFORM} style={styles.sheetOptionIcon} resizeMode="contain" />
                  <View style={styles.flex}>
                    <Text style={styles.sheetOptionName}>{v.name}</Text>
                    <Text style={styles.sheetOptionDesc}>{v.label}</Text>
                  </View>
                  {active && <Text style={styles.sheetCheck}>✓</Text>}
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>

      {/* SPEED PICKER MODAL */}
      <Modal
        visible={speedModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSpeedModalOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setSpeedModalOpen(false)}>
          <Pressable style={[styles.sheetCard, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Select Speaking Speed</Text>
            {SPEEDS.map((s) => {
              const active = s.id === selectedSpeed;
              return (
                <TouchableOpacity
                  key={s.id}
                  style={[styles.sheetOptionRow, active && styles.sheetOptionRowActive]}
                  onPress={() => {
                    setSelectedSpeed(s.id);
                    setSpeedModalOpen(false);
                  }}
                >
                  <Image source={ICON_SPEED} style={styles.sheetOptionIcon} resizeMode="contain" />
                  <View style={styles.flex}>
                    <Text style={styles.sheetOptionName}>{s.label}</Text>
                  </View>
                  {active && <Text style={styles.sheetCheck}>✓</Text>}
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>

      {/* SCRIPT PRESETS MODAL */}
      <Modal
        visible={ideasModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIdeasModalOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setIdeasModalOpen(false)}>
          <Pressable style={[styles.sheetCard, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Sample Scripts</Text>
            {SCRIPT_IDEAS.map((sample) => (
              <TouchableOpacity
                key={sample}
                style={styles.sheetOptionRow}
                onPress={() => {
                  setScript(sample);
                  setIdeasModalOpen(false);
                }}
              >
                <Text style={styles.sampleScriptText}>{sample}</Text>
              </TouchableOpacity>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: {
    flex: 1,
    backgroundColor: TOOL_THEME.bg,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 24,
    gap: 14,
  },

  greetingCard: {
    borderRadius: 20,
    padding: 16,
    backgroundColor: TOOL_THEME.violetLight,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
  },
  greetingHello: {
    fontSize: 23,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
  },
  greetingAccent: {
    color: TOOL_THEME.violet,
    fontWeight: '900',
  },
  greetingSub: {
    marginTop: 5,
    fontSize: 13,
    lineHeight: 19,
    color: TOOL_THEME.textSecondary,
    fontWeight: '500',
  },

  bentoRow: {
    flexDirection: 'row',
    gap: 12,
  },
  studioCard: {
    flex: 1,
    borderRadius: 18,
    padding: 14,
    backgroundColor: TOOL_THEME.card,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    gap: 8,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  cardTitle: {
    fontSize: 12.5,
    fontWeight: '600',
    color: TOOL_THEME.textMuted,
  },
  cardIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: TOOL_THEME.violetLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardIconViolet: {
    width: 16,
    height: 16,
    tintColor: TOOL_THEME.violet,
  },
  cardBigText: {
    fontSize: 18,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
  },
  chipTag: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: TOOL_THEME.violetLight,
  },
  chipTagText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: TOOL_THEME.violet,
  },

  emptyStageBox: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: TOOL_THEME.surface,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    gap: 10,
  },
  quickTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: TOOL_THEME.textMuted,
  },
  ideaList: {
    gap: 8,
  },
  ideaChip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
  },
  ideaChipText: {
    fontSize: 12.5,
    color: TOOL_THEME.violetText,
    fontWeight: '600',
    lineHeight: 18,
  },

  resultCard: {
    borderRadius: 20,
    padding: 16,
    backgroundColor: TOOL_THEME.card,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  resultTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  voiceMetaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  liveAudioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#CBD5E1',
  },
  liveAudioDotActive: {
    backgroundColor: TOOL_THEME.violet,
  },
  voiceMetaText: {
    fontSize: 13,
    fontWeight: '800',
    color: TOOL_THEME.violet,
  },
  statusTag: {
    fontSize: 12,
    fontWeight: '700',
    color: TOOL_THEME.textMuted,
  },
  waveBarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 44,
    marginBottom: 12,
    backgroundColor: TOOL_THEME.violetLight,
    borderRadius: 14,
  },
  waveBar: {
    width: 5,
    borderRadius: 3,
    backgroundColor: '#C4B5FD',
  },
  waveBarActive: {
    backgroundColor: TOOL_THEME.violet,
  },
  scriptText: {
    fontSize: 14.5,
    lineHeight: 22,
    color: TOOL_THEME.textPrimary,
    marginBottom: 16,
  },
  resultActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  playToggleBtn: {
    flex: 1.2,
    height: 44,
    borderRadius: 14,
    backgroundColor: TOOL_THEME.violet,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: TOOL_THEME.violet,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
    elevation: 3,
  },
  pauseToggleBtn: {
    backgroundColor: '#DC2626',
    shadowColor: '#DC2626',
  },
  playIconWhite: {
    width: 14,
    height: 14,
    tintColor: '#FFFFFF',
  },
  playTextWhite: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  secondaryActionBtn: {
    flex: 0.9,
    height: 44,
    borderRadius: 14,
    backgroundColor: TOOL_THEME.violetLight,
    borderWidth: 1.5,
    borderColor: TOOL_THEME.violetBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: TOOL_THEME.violet,
  },

  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 12,
  },
  sheetHandle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
    marginBottom: 12,
  },
  sheetOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    marginBottom: 8,
    backgroundColor: TOOL_THEME.surface,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
  },
  sheetOptionRowActive: {
    backgroundColor: TOOL_THEME.violetLight,
    borderColor: '#C4B5FD',
  },
  sheetOptionIcon: {
    width: 20,
    height: 20,
    tintColor: TOOL_THEME.violet,
  },
  sheetOptionName: {
    fontSize: 15,
    fontWeight: '700',
    color: TOOL_THEME.textPrimary,
  },
  sheetOptionDesc: {
    fontSize: 12,
    color: TOOL_THEME.textMuted,
    marginTop: 1,
  },
  sheetCheck: {
    fontSize: 16,
    fontWeight: '800',
    color: TOOL_THEME.violet,
  },
  sampleScriptText: {
    fontSize: 13.5,
    color: TOOL_THEME.textPrimary,
    lineHeight: 20,
  },
});
