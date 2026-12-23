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
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Tts from 'react-native-tts';
import { aiApi } from '../../api/aiApi';
import { useSpeechToText } from '../../hooks/useSpeechToText';
import { useAuth } from '../../store/AuthContext';
import { copyToClipboard } from '../../utils/clipboard';
import { downloadCodeFile } from '../../utils/codeFileExport';
import {
  ICON_COPY,
  ICON_DOWNLOAD,
  ICON_TOOL_VOICE,
  TOOL_THEME,
  ToolBottomInputBar,
  ToolTopBar,
} from './AiToolChrome';

const ICON_WAVEFORM: ImageSourcePropType = require('../../assets/glass-icons/voice_waveform.png');
const ICON_SPEED: ImageSourcePropType = require('../../assets/glass-icons/voice_speed.png');
const ICON_PLAY: ImageSourcePropType = require('../../assets/glass-icons/voice_play.png');
const ICON_PAUSE: ImageSourcePropType = require('../../assets/glass-icons/voice_pause.png');

const VOICES = [
  { id: 'kore', name: 'Kore', label: 'Female • Clear & Warm', gender: 'female' as const, pitch: 1.05, rateOffset: 0 },
  { id: 'zephyr', name: 'Zephyr', label: 'Female • Soft & Calm', gender: 'female' as const, pitch: 1.15, rateOffset: 0.02 },
  { id: 'fenrir', name: 'Fenrir', label: 'Male • Deep & Studio', gender: 'male' as const, pitch: 0.82, rateOffset: -0.02 },
  { id: 'puck', name: 'Puck', label: 'Male • Crisp & Dynamic', gender: 'male' as const, pitch: 0.94, rateOffset: 0.03 },
];

const SPEEDS = [
  { id: '0.75', label: '0.75x Slow', shortLabel: '0.75x', rate: 0.38 },
  { id: '1.0', label: '1.0x Normal', shortLabel: '1.0x', rate: 0.50 },
  { id: '1.25', label: '1.25x Fast', shortLabel: '1.25x', rate: 0.62 },
  { id: '1.5', label: '1.5x Turbo', shortLabel: '1.5x', rate: 0.72 },
];

const FEMALE_VOICE_HINTS = ['female', 'woman', 'samantha', 'karen', 'tessa', 'veena', 'lekha', 'victoria', 'moira', 'fiona', 'siri', 'zira', 'hazel', 'susan', 'aria', 'jenny', 'emma', 'en-us-x-sfg', 'en-us-x-tpf', 'en-in-x-ena', 'en-gb-x-gba'];
const MALE_VOICE_HINTS = ['male', 'man', 'daniel', 'alex', 'rishi', 'arthur', 'aaron', 'fred', 'oliver', 'david', 'mark', 'george', 'ryan', 'guy', 'en-us-x-tpd', 'en-us-x-iom', 'en-in-x-enc', 'en-gb-x-gbd'];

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
  const [attachModalOpen, setAttachModalOpen] = useState(false);
  const [pageModalOpen, setPageModalOpen] = useState(false);
  const [pageDraft, setPageDraft] = useState('');
  const [copiedScript, setCopiedScript] = useState(false);
  const [deviceVoices, setDeviceVoices] = useState<{ female: string[]; male: string[] }>({ female: [], male: [] });
  const [generatedVoice, setGeneratedVoice] = useState<{
    script: string;
    voice: string;
    speed: string;
    durationSeconds?: number;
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
      if (voiceModalOpen || speedModalOpen || ideasModalOpen || pageModalOpen || attachModalOpen) {
        setVoiceModalOpen(false);
        setSpeedModalOpen(false);
        setIdeasModalOpen(false);
        setPageModalOpen(false);
        setAttachModalOpen(false);
        return true;
      }
      handleGoBack();
      return true;
    };
    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, [navigation, voiceModalOpen, speedModalOpen, ideasModalOpen, pageModalOpen, attachModalOpen]);

  useEffect(() => {
    let finishSub: any;
    let cancelSub: any;
    try {
      Tts.setDefaultRate(0.5);
      Tts.setDefaultPitch(1.0);
      finishSub = Tts.addEventListener('tts-finish', () => setIsPlaying(false));
      cancelSub = Tts.addEventListener('tts-cancel', () => setIsPlaying(false));
      Tts.voices()
        .then((voices: any[]) => {
          if (!Array.isArray(voices)) return;
          const enVoices = voices.filter(
            (v) => !v?.notInstalled && String(v?.language || '').toLowerCase().startsWith('en')
          );
          const pool = enVoices.length > 0 ? enVoices : voices.filter((v) => !v?.notInstalled);
          const female: string[] = [];
          const male: string[] = [];
          for (const v of pool) {
            const hay = `${v?.id || ''} ${v?.name || ''}`.toLowerCase();
            if (FEMALE_VOICE_HINTS.some((h) => hay.includes(h))) {
              female.push(v.id);
            } else if (MALE_VOICE_HINTS.some((h) => hay.includes(h))) {
              male.push(v.id);
            }
          }
          setDeviceVoices({ female, male });
        })
        .catch(() => {});
    } catch {}

    return () => {
      try {
        finishSub?.remove?.();
        cancelSub?.remove?.();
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

  const playSpeech = async (
    textToSpeak: string,
    voiceOverride = selectedVoice,
    speedIdOverride = selectedSpeed
  ) => {
    try {
      Tts.stop();
      setIsPlaying(true);
      const speedObj = SPEEDS.find((s) => s.id === speedIdOverride) || SPEEDS[1];
      const genderList =
        voiceOverride.gender === 'female' ? deviceVoices.female : deviceVoices.male;
      const voiceSlot = voiceOverride.id === 'zephyr' || voiceOverride.id === 'puck' ? 1 : 0;
      const systemVoiceId = genderList[voiceSlot] || genderList[0];
      if (systemVoiceId) {
        try {
          await Tts.setDefaultVoice(systemVoiceId);
        } catch {}
      }
      const effectiveRate = Math.max(0.25, Math.min(0.95, speedObj.rate + voiceOverride.rateOffset));
      Tts.setDefaultPitch(voiceOverride.pitch);
      Tts.setDefaultRate(effectiveRate);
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

  const handlePasteFromClipboard = async (target: 'script' | 'modal' = 'script') => {
    try {
      const clip = (await Clipboard.getString())?.trim() || '';
      if (!clip) {
        Alert.alert('Clipboard Empty', 'Copy any page, article, or PDF text first, then tap Paste.');
        return;
      }
      const trimmed = clip.slice(0, 15000);
      if (target === 'modal') {
        setPageDraft((prev) => (prev.trim() ? `${prev.trim()}\n\n${trimmed}` : trimmed).slice(0, 15000));
      } else {
        setScript((prev) => (prev.trim() ? `${prev.trim()}\n\n${trimmed}` : trimmed).slice(0, 15000));
      }
    } catch {
      Alert.alert('Paste Error', 'Unable to read clipboard content.');
    }
  };

  const handleGenerateVoice = async () => {
    stopListening();
    const cleanScript = script.trim();
    if (!cleanScript) {
      Alert.alert('Input Required', 'Please enter or paste page text below, or tap the mic icon to speak.');
      return;
    }

    setGenerating(true);
    setGeneratedVoice(null);

    const speedVal = parseFloat(selectedSpeed) || 1.0;
    const words = cleanScript.split(/\s+/).filter(Boolean).length;
    const estDuration = Math.max(2, Math.ceil(words / (2.5 * speedVal)));

    const output = {
      script: cleanScript,
      voice: `${selectedVoice.name} (${selectedVoice.gender === 'female' ? 'Female' : 'Male'})`,
      speed: `${selectedSpeed}x`,
      durationSeconds: estDuration,
    };

    setGeneratedVoice(output);
    void playSpeech(cleanScript, selectedVoice, selectedSpeed);
    setGenerating(false);

    // Sync with backend AI Voice API & save to SavedOutput collection
    void (async () => {
      try {
        const res = await aiApi.generateVoice({
          script: cleanScript,
          voice: selectedVoice.name,
          speed: speedVal,
          language: 'English',
        });
        if (res?.data?.durationSeconds) {
          setGeneratedVoice((prev) =>
            prev ? { ...prev, durationSeconds: res.data.durationSeconds } : prev
          );
        }
        await aiApi.saveOutput({
          title: `Voice: ${cleanScript.slice(0, 48)}${cleanScript.length > 48 ? '...' : ''}`,
          toolType: 'voice',
          prompt: cleanScript,
          content: cleanScript,
          metadata: {
            voice: selectedVoice.name,
            gender: selectedVoice.gender,
            speed: speedVal,
            words,
            durationSeconds: res?.data?.durationSeconds || estDuration,
          },
        });
      } catch {}
    })();
  };

  const wordCount = useMemo(() => script.trim().split(/\s+/).filter(Boolean).length, [script]);
  const pageCount = Math.max(1, Math.ceil(wordCount / 250));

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
              Tap + in the input bar to add pages, PDFs, or files — or tap the mic to speak.
            </Text>
            {wordCount > 0 && (
              <Text style={styles.docStatsText}>
                {wordCount} words · ~{pageCount} {pageCount === 1 ? 'page' : 'pages'} · {selectedVoice.name} ({selectedVoice.gender}) · {selectedSpeed}x
              </Text>
            )}
          </View>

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
                  {!copiedScript && (
                    <Image source={ICON_COPY} style={styles.secondaryActionIcon} resizeMode="contain" />
                  )}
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
                  <Image source={ICON_DOWNLOAD} style={styles.secondaryActionIcon} resizeMode="contain" />
                  <Text style={styles.secondaryActionText}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </ScrollView>

        {/* UNIFIED BOTTOM FLOATING WHITE/VIOLET INPUT BAR WITH TOOL ICON & MIC */}
        <ToolBottomInputBar
          value={script}
          onChangeText={setScript}
          placeholder="Paste page/PDF text or tap mic to speak..."
          isListening={isListening}
          onToggleListening={toggleListening}
          onSubmit={handleGenerateVoice}
          loading={generating}
          toolIcon={ICON_TOOL_VOICE}
          modeLabel={`${selectedVoice.name} (${selectedVoice.gender === 'female' ? 'F' : 'M'})`}
          onPressMode={() => setVoiceModalOpen(true)}
          extraPills={[
            {
              key: 'speed',
              icon: ICON_SPEED,
              label: activeSpeedObj.shortLabel,
              onPress: () => setSpeedModalOpen(true),
              variant: 'violet',
              showChevron: true,
              tintIcon: true,
            },
          ]}
          ideasLabel="Scripts"
          onPressAttach={() => setAttachModalOpen(true)}
          onPressPlus={() => setIdeasModalOpen(true)}
          maxLength={15000}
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
                    if (generatedVoice) {
                      setGeneratedVoice((prev) =>
                        prev ? { ...prev, voice: `${v.name} (${v.gender === 'female' ? 'Female' : 'Male'})` } : prev
                      );
                      if (isPlaying) {
                        void playSpeech(generatedVoice.script, v, selectedSpeed);
                      }
                    }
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
                    if (generatedVoice) {
                      setGeneratedVoice((prev) =>
                        prev ? { ...prev, speed: `${s.id}x` } : prev
                      );
                      if (isPlaying) {
                        void playSpeech(generatedVoice.script, selectedVoice, s.id);
                      }
                    }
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

      {/* + ATTACH MENU MODAL (FILES / PDF / PAGES / COPY-PASTE) */}
      <Modal
        visible={attachModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAttachModalOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setAttachModalOpen(false)}>
          <Pressable style={[styles.sheetCard, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Add Files, PDF & Pages</Text>

            <TouchableOpacity
              style={styles.sheetOptionRow}
              onPress={() => {
                setAttachModalOpen(false);
                void handlePasteFromClipboard('script');
              }}
            >
              <Text style={styles.attachEmoji}>📋</Text>
              <View style={styles.flex}>
                <Text style={styles.sheetOptionName}>Paste Page / Copied Text</Text>
                <Text style={styles.sheetOptionDesc}>Instantly paste copied PDF, article, or document text</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetOptionRow}
              onPress={() => {
                setAttachModalOpen(false);
                setPageDraft(script);
                setPageModalOpen(true);
              }}
            >
              <Text style={styles.attachEmoji}>📄</Text>
              <View style={styles.flex}>
                <Text style={styles.sheetOptionName}>Add PDF / Multi-Page Document</Text>
                <Text style={styles.sheetOptionDesc}>Open full-page editor for long PDFs, notes & chapters</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetOptionRow}
              onPress={() => {
                setAttachModalOpen(false);
                setIdeasModalOpen(true);
              }}
            >
              <Text style={styles.attachEmoji}>📁</Text>
              <View style={styles.flex}>
                <Text style={styles.sheetOptionName}>Sample Pages & Scripts</Text>
                <Text style={styles.sheetOptionDesc}>Load ready-to-read sample pages and scripts</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sheetOptionRow}
              onPress={() => {
                setAttachModalOpen(false);
                toggleListening();
              }}
            >
              <Text style={styles.attachEmoji}>🎙️</Text>
              <View style={styles.flex}>
                <Text style={styles.sheetOptionName}>Voice Input (Dictate)</Text>
                <Text style={styles.sheetOptionDesc}>Speak into the microphone to convert speech to text</Text>
              </View>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ADD PAGE / PDF TEXT MODAL */}
      <Modal
        visible={pageModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPageModalOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setPageModalOpen(false)}>
          <Pressable style={[styles.sheetCard, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <View style={styles.pageModalHeader}>
              <Text style={styles.sheetTitle}>Add Page / PDF Text</Text>
              <TouchableOpacity
                style={styles.quickDocBtn}
                onPress={() => handlePasteFromClipboard('modal')}
              >
                <Text style={styles.quickDocBtnText}>📋 Paste</Text>
              </TouchableOpacity>
            </View>
            <TextInput
              style={styles.pageTextArea}
              multiline
              maxLength={15000}
              placeholder="Paste long article, book page, study notes, or PDF text here..."
              placeholderTextColor={TOOL_THEME.placeholder}
              value={pageDraft}
              onChangeText={setPageDraft}
              textAlignVertical="top"
            />
            <View style={styles.pageModalFooter}>
              <TouchableOpacity
                style={styles.secondaryActionBtn}
                onPress={() => setPageDraft('')}
              >
                <Text style={styles.secondaryActionText}>Clear</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.playToggleBtn, { flex: 1 }]}
                onPress={() => {
                  setScript(pageDraft.trim());
                  setPageModalOpen(false);
                }}
              >
                <Text style={styles.playTextWhite}>Use This Text</Text>
              </TouchableOpacity>
            </View>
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
  quickDocRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  quickDocBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
  },
  quickDocBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: TOOL_THEME.violet,
  },
  docStatsText: {
    marginTop: 8,
    fontSize: 11.5,
    fontWeight: '600',
    color: TOOL_THEME.violetText,
  },
  attachEmoji: {
    fontSize: 22,
    width: 28,
    textAlign: 'center',
  },
  pageModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  pageTextArea: {
    minHeight: 180,
    maxHeight: 280,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    backgroundColor: TOOL_THEME.surface,
    padding: 12,
    fontSize: 14,
    lineHeight: 20,
    color: TOOL_THEME.textPrimary,
    marginBottom: 12,
  },
  pageModalFooter: {
    flexDirection: 'row',
    gap: 10,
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  secondaryActionIcon: {
    width: 15,
    height: 15,
    tintColor: TOOL_THEME.violet,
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
