import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
  TextInput,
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

const VOICE_BACKDROP: ImageSourcePropType = require('../../assets/glass-icons/voice_backdrop.jpg');
const ICON_MIC: ImageSourcePropType = require('../../assets/glass-icons/mic.png');
const ICON_PLUS: ImageSourcePropType = require('../../assets/glass-icons/plus.png');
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
  'Attention everyone: our sprint demo begins at 3 PM sharp. Please prepare your latest updates.',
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
    } catch (e) {}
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
    } catch (e) {}

    return () => {
      try {
        Tts.stop();
      } catch (e) {}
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
    } catch (e) {}
    setIsPlaying(false);
  };

  const handleGenerateVoice = async () => {
    stopListening();
    const cleanScript = script.trim();
    if (!cleanScript) {
      Alert.alert('Input Required', 'Please enter or speak the script text for your voiceover narration.');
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
    <View style={styles.root}>
      <StatusBar translucent backgroundColor="transparent" barStyle="light-content" />

      {/* UNBLURRED ACOUSTIC STUDIO BACKGROUND */}
      <Image source={VOICE_BACKDROP} style={StyleSheet.absoluteFillObject} resizeMode="cover" />

      <SafeAreaView style={styles.flex} edges={['top']}>
        {/* TRANSPARENT TOP HEADER */}
        <View style={styles.topRow}>
          <TouchableOpacity style={styles.transparentCircleBtn} onPress={handleGoBack} activeOpacity={0.8}>
            <Text style={styles.topBackArrow}>‹</Text>
          </TouchableOpacity>

          <View style={styles.transparentBadge}>
            <Text style={styles.transparentBadgeText}>AI Voice Studio</Text>
          </View>

          <TouchableOpacity
            style={styles.transparentPillBtn}
            onPress={() => {
              stopListening();
              stopSpeech();
              setScript('');
              setGeneratedVoice(null);
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.transparentPillText}>Reset</Text>
          </TouchableOpacity>
        </View>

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
            {/* GREETING */}
            <View style={styles.greetingBlock}>
              <Text style={styles.greetingHello}>Hello, {firstName}</Text>
              <Text style={styles.greetingSub}>AI voice narration studio</Text>
            </View>

            {/* TRANSPARENT 2-COLUMN CONTROLS */}
            <View style={styles.bentoRow}>
              <TouchableOpacity
                style={styles.transparentCard}
                onPress={() => setVoiceModalOpen(true)}
                activeOpacity={0.84}
              >
                <View style={styles.cardTopRow}>
                  <Text style={styles.cardTitle}>Voice Model</Text>
                  <Image source={ICON_WAVEFORM} style={styles.cardIconCyan} resizeMode="contain" />
                </View>

                <Text style={styles.cardBigText}>{selectedVoice.name}</Text>

                <View style={styles.transparentChipTag}>
                  <Text style={styles.transparentChipText}>{selectedVoice.label}</Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.transparentCard}
                onPress={() => setSpeedModalOpen(true)}
                activeOpacity={0.84}
              >
                <View style={styles.cardTopRow}>
                  <Text style={styles.cardTitle}>Tempo Speed</Text>
                  <Image source={ICON_SPEED} style={styles.cardIconCyan} resizeMode="contain" />
                </View>

                <Text style={styles.cardBigText}>{activeSpeedObj.shortLabel}</Text>

                <View style={styles.transparentChipTag}>
                  <Text style={styles.transparentChipText}>{activeSpeedObj.label}</Text>
                </View>
              </TouchableOpacity>
            </View>

            {/* GENERATED VOICE OUTPUT STAGE (Transparent Card) */}
            {generatedVoice && (
              <View style={styles.resultTransparentCard}>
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

                {/* WAVEFORM VISUALIZER */}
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
                      style={isPlaying ? styles.playIconWhite : styles.playIconDark}
                      resizeMode="contain"
                    />
                    <Text style={isPlaying ? styles.pauseTextWhite : styles.playTextDark}>
                      {isPlaying ? 'Pause' : 'Play'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.transparentActionBtn}
                    onPress={() => {
                      copyToClipboard(generatedVoice.script, 'Script');
                      setCopiedScript(true);
                      setTimeout(() => setCopiedScript(false), 1800);
                    }}
                    activeOpacity={0.82}
                  >
                    <Text style={styles.transparentActionText}>
                      {copiedScript ? '✓ Copied' : 'Copy'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.transparentActionBtn}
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
                    <Text style={styles.transparentActionText}>Save</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>

          {/* BOTTOM FLOATING TRANSPARENT INPUT + VOICE DOCK */}
          <View style={[styles.dockWrapper, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            {isListening && (
              <View style={styles.listeningPill}>
                <View style={styles.listeningDot} />
                <Text style={styles.listeningText}>Listening... Tap mic to finish</Text>
              </View>
            )}

            <View style={styles.transparentBottomDock}>
              <TouchableOpacity
                style={styles.dockPlusCircle}
                onPress={() => setIdeasModalOpen(true)}
                activeOpacity={0.82}
              >
                <Image source={ICON_PLUS} style={styles.dockIconWhite} resizeMode="contain" />
              </TouchableOpacity>

              <TextInput
                style={styles.dockTextInput}
                multiline
                maxLength={1000}
                placeholder={isListening ? 'Speak script now...' : 'Enter script to speak...'}
                placeholderTextColor="rgba(226, 232, 240, 0.72)"
                value={script}
                onChangeText={setScript}
              />

              <TouchableOpacity
                style={[styles.dockMicBtn, isListening && styles.dockMicBtnActive]}
                onPress={toggleListening}
                activeOpacity={0.82}
              >
                <Image
                  source={ICON_MIC}
                  style={styles.dockIconWhite}
                  resizeMode="contain"
                />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.dockSendBtn, (!script.trim() || generating) && styles.dockSendBtnSoft]}
                onPress={handleGenerateVoice}
                disabled={generating}
                activeOpacity={0.86}
              >
                {generating ? (
                  <ActivityIndicator size="small" color="#061822" />
                ) : (
                  <Image source={ICON_WAVEFORM} style={styles.dockSendIcon} resizeMode="contain" />
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* VOICE PICKER MODAL */}
      <Modal
        visible={voiceModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setVoiceModalOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setVoiceModalOpen(false)}>
          <Pressable style={[styles.darkSheet, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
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
          <Pressable style={[styles.darkSheet, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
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
          <Pressable style={[styles.darkSheet, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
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
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#061822',
  },
  flex: {
    flex: 1,
  },

  // TRANSPARENT HEADER BAR
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 8,
  },
  transparentCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'transparent',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBackArrow: {
    fontSize: 24,
    fontWeight: '600',
    color: '#FFFFFF',
    marginTop: -2,
  },
  transparentBadge: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(165, 243, 252, 0.3)',
  },
  transparentBadgeText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#E0F2FE',
  },
  transparentPillBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 99,
    backgroundColor: 'transparent',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.34)',
  },
  transparentPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 26,
    paddingBottom: 24,
  },

  // GREETING
  greetingBlock: {
    marginBottom: 22,
  },
  greetingHello: {
    fontSize: 30,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  greetingSub: {
    marginTop: 4,
    fontSize: 20,
    fontWeight: '300',
    color: 'rgba(224, 242, 254, 0.84)',
  },

  // PURE TRANSPARENT 2-COL CARDS
  bentoRow: {
    flexDirection: 'row',
    gap: 12,
  },
  transparentCard: {
    flex: 1,
    minHeight: 158,
    borderRadius: 24,
    padding: 15,
    backgroundColor: 'rgba(6, 24, 34, 0.16)',
    borderWidth: 1.2,
    borderColor: 'rgba(165, 243, 252, 0.32)',
    justifyContent: 'space-between',
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  cardTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    color: 'rgba(224, 242, 254, 0.85)',
  },
  cardIconCyan: {
    width: 18,
    height: 18,
    tintColor: '#67E8F9',
  },
  cardBigText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 8,
  },
  transparentChipTag: {
    alignSelf: 'flex-start',
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: 'rgba(103, 232, 249, 0.38)',
    backgroundColor: 'transparent',
  },
  transparentChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#A5F3FC',
  },

  // RESULT TRANSPARENT CARD
  resultTransparentCard: {
    marginTop: 18,
    borderRadius: 24,
    padding: 16,
    backgroundColor: 'rgba(6, 24, 34, 0.24)',
    borderWidth: 1.2,
    borderColor: 'rgba(165, 243, 252, 0.34)',
  },
  resultTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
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
    backgroundColor: '#64748B',
  },
  liveAudioDotActive: {
    backgroundColor: '#22D3EE',
  },
  voiceMetaText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#67E8F9',
  },
  statusTag: {
    fontSize: 12,
    fontWeight: '700',
    color: 'rgba(226, 232, 240, 0.8)',
  },
  waveBarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 44,
    marginBottom: 14,
  },
  waveBar: {
    width: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(148, 163, 184, 0.45)',
  },
  waveBarActive: {
    backgroundColor: '#22D3EE',
  },
  scriptText: {
    fontSize: 14.5,
    lineHeight: 22,
    color: '#F8FAFC',
    marginBottom: 16,
  },
  resultActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  playToggleBtn: {
    flex: 1.2,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#22D3EE',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  pauseToggleBtn: {
    backgroundColor: '#EF4444',
  },
  playIconDark: {
    width: 14,
    height: 14,
    tintColor: '#061822',
  },
  playIconWhite: {
    width: 14,
    height: 14,
    tintColor: '#FFFFFF',
  },
  playTextDark: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#061822',
  },
  pauseTextWhite: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  transparentActionBtn: {
    flex: 0.9,
    height: 42,
    borderRadius: 14,
    backgroundColor: 'transparent',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  transparentActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // FLOATING TRANSPARENT BOTTOM INPUT DOCK
  dockWrapper: {
    paddingHorizontal: 14,
    paddingTop: 6,
  },
  listeningPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(220, 38, 38, 0.85)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 99,
    marginBottom: 8,
  },
  listeningDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
  },
  listeningText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  transparentBottomDock: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 34,
    paddingVertical: 8,
    paddingHorizontal: 8,
    backgroundColor: 'rgba(6, 24, 34, 0.32)',
    borderWidth: 1.3,
    borderColor: 'rgba(255, 255, 255, 0.34)',
    gap: 8,
  },
  dockPlusCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'transparent',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockIconWhite: {
    width: 20,
    height: 20,
    tintColor: '#FFFFFF',
  },
  dockTextInput: {
    flex: 1,
    fontSize: 15,
    color: '#FFFFFF',
    maxHeight: 88,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  dockMicBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockMicBtnActive: {
    backgroundColor: '#EF4444',
    borderColor: '#EF4444',
  },
  dockSendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#22D3EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockSendBtnSoft: {
    backgroundColor: 'rgba(34, 211, 238, 0.65)',
  },
  dockSendIcon: {
    width: 20,
    height: 20,
    tintColor: '#061822',
  },

  // DARK PICKER MODALS
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.6)',
    justifyContent: 'flex-end',
  },
  darkSheet: {
    backgroundColor: '#0B1E2B',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: 1,
    borderColor: 'rgba(103, 232, 249, 0.28)',
  },
  sheetHandle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(148, 163, 184, 0.45)',
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 12,
  },
  sheetOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    marginBottom: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  sheetOptionRowActive: {
    backgroundColor: 'rgba(34, 211, 238, 0.14)',
    borderColor: '#22D3EE',
  },
  sheetOptionIcon: {
    width: 20,
    height: 20,
    tintColor: '#67E8F9',
  },
  sheetOptionName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  sheetOptionDesc: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 1,
  },
  sheetCheck: {
    fontSize: 16,
    fontWeight: '800',
    color: '#22D3EE',
  },
  sampleScriptText: {
    fontSize: 13.5,
    color: '#E2E8F0',
    lineHeight: 20,
  },
});
