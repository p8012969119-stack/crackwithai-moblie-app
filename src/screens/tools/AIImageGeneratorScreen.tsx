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
import { aiApi } from '../../api/aiApi';
import { useSpeechToText } from '../../hooks/useSpeechToText';
import { useAuth } from '../../store/AuthContext';
import { copyToClipboard } from '../../utils/clipboard';
import { downloadImageAsset } from '../../utils/codeFileExport';

const GLASS_BACKDROP: ImageSourcePropType = require('../../assets/glass-icons/glass_backdrop.jpg');
const ICON_MIC: ImageSourcePropType = require('../../assets/glass-icons/mic.png');
const ICON_PLUS: ImageSourcePropType = require('../../assets/glass-icons/plus.png');
const ICON_SPARKLES: ImageSourcePropType = require('../../assets/glass-icons/sparkles.png');
const ICON_PALETTE: ImageSourcePropType = require('../../assets/glass-icons/palette.png');
const ICON_RATIO: ImageSourcePropType = require('../../assets/glass-icons/ratio.png');
const ICON_DOWNLOAD: ImageSourcePropType = require('../../assets/glass-icons/download.png');

interface StylePreset {
  id: string;
  label: string;
  tagline: string;
  orbColor: string;
  accentTint: string;
}

interface AspectSpec {
  id: string;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  ratioValue: number;
}

const STYLE_PRESETS: StylePreset[] = [
  { id: 'Photorealistic', label: 'Photorealistic', tagline: 'DSLR studio depth & realism', orbColor: '#6366F1', accentTint: '#E0E7FF' },
  { id: '3D Render', label: '3D Render', tagline: 'Octane glossy glass & depth', orbColor: '#0EA5E9', accentTint: '#E0F2FE' },
  { id: 'Anime', label: 'Anime', tagline: 'Vibrant illustrated frames', orbColor: '#EC4899', accentTint: '#FCE7F3' },
  { id: 'Cyberpunk', label: 'Cyberpunk', tagline: 'Neon lights & synth haze', orbColor: '#8B5CF6', accentTint: '#EDE9FE' },
  { id: 'Cinematic', label: 'Cinematic', tagline: '35mm film color grade', orbColor: '#F59E0B', accentTint: '#FEF3C7' },
  { id: 'Digital Art', label: 'Digital Art', tagline: 'Detailed concept painting', orbColor: '#10B981', accentTint: '#D1FAE5' },
];

const ASPECT_RATIOS: AspectSpec[] = [
  { id: '1:1', label: '1:1 Square • 8K HD', shortLabel: 'Square', width: 1024, height: 1024, ratioValue: 1 },
  { id: '16:9', label: '16:9 Wide • Cinema', shortLabel: 'Landscape', width: 1280, height: 720, ratioValue: 16 / 9 },
  { id: '9:16', label: '9:16 Story • Vertical', shortLabel: 'Portrait', width: 720, height: 1280, ratioValue: 9 / 16 },
  { id: '4:3', label: '4:3 Classic • Editorial', shortLabel: 'Classic', width: 1024, height: 768, ratioValue: 4 / 3 },
];

const PROMPT_IDEAS = [
  'Futuristic electric supercar glowing in soft rain at twilight',
  'Minimalist frosted glass astronaut floating in pastel space',
  'Serene mountain lake cabin at sunrise with warm mist reflections',
  'Ultra-detailed studio product shot of transparent glass headphones',
];

export const AIImageGeneratorScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const scrollViewRef = useRef<ScrollView>(null);
  const { user } = useAuth();

  const [prompt, setPrompt] = useState('');
  const [selectedStyle, setSelectedStyle] = useState<StylePreset>(STYLE_PRESETS[0]);
  const [selectedRatio, setSelectedRatio] = useState<AspectSpec>(ASPECT_RATIOS[0]);
  const [generating, setGenerating] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [styleModalOpen, setStyleModalOpen] = useState(false);
  const [ratioModalOpen, setRatioModalOpen] = useState(false);
  const [ideasModalOpen, setIdeasModalOpen] = useState(false);
  const [fullViewOpen, setFullViewOpen] = useState(false);

  const [generatedImage, setGeneratedImage] = useState<{
    imageUrl: string;
    prompt: string;
    ratioValue: number;
    styleName: string;
  } | null>(null);

  const firstName = useMemo(() => {
    const rawName = String(user?.fullName || user?.name || 'Creator').trim();
    return rawName.split(/\s+/)[0] || 'Creator';
  }, [user?.fullName, user?.name]);

  const userAvatarUri = user?.profileImage || user?.avatar;

  const { isListening, toggleListening, stopListening } = useSpeechToText({
    getCurrentText: () => prompt,
    onTextReceived: (text) => setPrompt(text.slice(0, 500)),
  });

  const handleGoBack = () => {
    stopListening();
    if (navigation?.canGoBack?.()) {
      navigation.goBack();
    } else {
      navigation?.navigate?.('MainTabs', { screen: 'ToolsTab' });
    }
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (fullViewOpen) {
        setFullViewOpen(false);
        return true;
      }
      if (styleModalOpen || ratioModalOpen || ideasModalOpen) {
        setStyleModalOpen(false);
        setRatioModalOpen(false);
        setIdeasModalOpen(false);
        return true;
      }
      handleGoBack();
      return true;
    });
    return () => sub.remove();
  }, [fullViewOpen, styleModalOpen, ratioModalOpen, ideasModalOpen]);

  const handleGenerateImage = async () => {
    stopListening();
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      Alert.alert('Describe Your Image', 'Enter a visual prompt or tap the microphone icon to speak.');
      return;
    }

    setGenerating(true);
    setGeneratedImage(null);
    setImageFailed(false);
    setDownloadNotice(null);

    const seed = Math.floor(Math.random() * 1000000);
    const enhancedPrompt = `${cleanPrompt}, ${selectedStyle.label} style, masterpiece, 8k resolution, highly detailed`;
    const fallbackUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(enhancedPrompt)}?width=${selectedRatio.width}&height=${selectedRatio.height}&seed=${seed}&nologo=true`;

    try {
      const res = await aiApi.generateImage(enhancedPrompt, {
        style: selectedStyle.label,
        aspectRatio: selectedRatio.id,
        quality: 'high',
      });

      const finalUrl = res?.data?.imageUrl || fallbackUrl;
      setImageLoading(true);
      setGeneratedImage({
        imageUrl: finalUrl,
        prompt: cleanPrompt,
        ratioValue: selectedRatio.ratioValue,
        styleName: selectedStyle.label,
      });
    } catch (err: any) {
      console.warn('[AIImageGeneratorScreen] Fallback image URL used:', err?.message || err);
      setImageLoading(true);
      setGeneratedImage({
        imageUrl: fallbackUrl,
        prompt: cleanPrompt,
        ratioValue: selectedRatio.ratioValue,
        styleName: selectedStyle.label,
      });
    } finally {
      setGenerating(false);
      setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 140);
    }
  };

  const handleSaveImage = async () => {
    if (!generatedImage?.imageUrl || downloading) return;
    setDownloading(true);
    try {
      const slug = generatedImage.prompt
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 24) || 'crackwithai_art';
      const saved = await downloadImageAsset({
        imageUrl: generatedImage.imageUrl,
        fileName: `${slug}_${Date.now()}.jpg`,
        mimeType: 'image/jpeg',
      });

      if (saved.savedToDevice) {
        setDownloadNotice(`Saved to ${saved.locationLabel}`);
        Alert.alert('Image Downloaded', `${saved.fileName} saved to ${saved.locationLabel}.`);
      } else {
        setDownloadNotice('Opened Share sheet');
      }
    } catch (err: any) {
      Alert.alert('Download Failed', err?.message || 'Unable to save image right now.');
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyUrl = () => {
    if (!generatedImage?.imageUrl) return;
    copyToClipboard(generatedImage.imageUrl, 'Image Link');
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleReset = () => {
    stopListening();
    setPrompt('');
    setGeneratedImage(null);
    setDownloadNotice(null);
    setImageFailed(false);
  };

  return (
    <View style={styles.root}>
      <StatusBar translucent backgroundColor="transparent" barStyle="dark-content" />

      {/* FROSTED LIQUID GLASS BACKGROUND */}
      <Image
        source={GLASS_BACKDROP}
        style={StyleSheet.absoluteFillObject}
        resizeMode="cover"
        blurRadius={Platform.OS === 'ios' ? 14 : 6}
      />
      <View pointerEvents="none" style={styles.glassCanvasVeil} />

      <SafeAreaView style={styles.flex} edges={['top']}>
        {/* MINIMAL GLASS TOP BAR */}
        <View style={styles.topGlassBar}>
          <TouchableOpacity style={styles.topGlassCircle} onPress={handleGoBack} activeOpacity={0.8}>
            <Text style={styles.topBackArrow}>‹</Text>
          </TouchableOpacity>

          <View style={styles.topGlassBadge}>
            <Text style={styles.topGlassBadgeText}>AI Image Studio</Text>
          </View>

          <TouchableOpacity style={styles.topGlassPill} onPress={handleReset} activeOpacity={0.8}>
            <Text style={styles.topGlassPillText}>Reset</Text>
          </TouchableOpacity>
        </View>

        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
        >
          <ScrollView
            ref={scrollViewRef}
            style={styles.flex}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* GREETING SECTION MATCHING GLASS MOCKUP */}
            <View style={styles.greetingBlock}>
              <View style={styles.greetingRow}>
                <Text style={styles.greetingHello}>Hello, </Text>
                <View style={styles.avatarRing}>
                  {userAvatarUri ? (
                    <Image source={{ uri: userAvatarUri }} style={styles.avatarImage} />
                  ) : (
                    <Text style={styles.avatarMonogram}>{firstName.charAt(0).toUpperCase()}</Text>
                  )}
                </View>
                <Text style={styles.greetingName} numberOfLines={1}>
                  {' '}{firstName}
                </Text>
              </View>
              <Text style={styles.greetingSub}>Your visual studio for today</Text>
            </View>

            {/* TWO FROSTED BENTO GLASS CARDS */}
            <View style={styles.bentoRow}>
              {/* LEFT GLASS TILE: STYLE PRESET */}
              <TouchableOpacity
                style={styles.glassTileLeft}
                onPress={() => setStyleModalOpen(true)}
                activeOpacity={0.86}
              >
                <View style={styles.tileTopRow}>
                  <Text style={styles.tileHeading}>Art Style</Text>
                  <View style={styles.tileMiniGlassIcon}>
                    <Image source={ICON_PALETTE} style={styles.tileMiniIconImg} resizeMode="contain" />
                  </View>
                </View>

                <Text style={styles.tileBodyMuted}>
                  Active preset:{'\n'}
                  <Text style={styles.tileBodyStrong}>{selectedStyle.label}</Text>
                </Text>

                <View style={styles.orbDecorRow}>
                  <View style={styles.glassOrbRing}>
                    <View style={[styles.glassOrbDot, { backgroundColor: selectedStyle.orbColor }]} />
                  </View>
                  <View style={styles.glassOrbSolid}>
                    <Text style={styles.glassOrbTag}>8K</Text>
                  </View>
                </View>
              </TouchableOpacity>

              {/* RIGHT GLASS TILE: CANVAS RATIO & QUALITY */}
              <TouchableOpacity
                style={styles.glassTileRight}
                onPress={() => setRatioModalOpen(true)}
                activeOpacity={0.86}
              >
                <View style={styles.iridescentWarmGlow} />
                <View style={styles.tileTopRow}>
                  <Text style={styles.tileHeading}>Canvas{'\n'}Aspect Ratio</Text>
                  <View style={styles.tileMiniGlassIcon}>
                    <Image source={ICON_RATIO} style={styles.tileMiniIconImg} resizeMode="contain" />
                  </View>
                </View>

                <Text style={styles.tileBigValue}>{selectedRatio.id}</Text>

                <View style={styles.innerFloatCard}>
                  <View style={styles.innerFloatHeader}>
                    <Text style={styles.innerFloatTitle}>{selectedRatio.shortLabel}</Text>
                    <View style={styles.greenDot} />
                  </View>
                  <Text style={styles.innerFloatSub} numberOfLines={1}>
                    {selectedRatio.width}×{selectedRatio.height}px
                  </Text>
                </View>
              </TouchableOpacity>
            </View>

            {/* PAGE INDICATOR DOT JUST LIKE MOCKUP */}
            {!generatedImage && !generating && (
              <View style={styles.dotIndicatorRow}>
                <View style={styles.dotIndicatorActive} />
              </View>
            )}

            {/* LOADING GLASS CARD WHEN GENERATING */}
            {generating && (
              <View style={styles.glassStatusCard}>
                <ActivityIndicator size="small" color="#4F46E5" />
                <View style={styles.flex}>
                  <Text style={styles.glassStatusTitle}>Creating {selectedStyle.label} Artwork</Text>
                  <Text style={styles.glassStatusSub}>Rendering {selectedRatio.id} high-resolution canvas...</Text>
                </View>
              </View>
            )}

            {/* GENERATED IMAGE GLASS STAGE (SHOWN ONLY AFTER GENERATE) */}
            {generatedImage && (
              <View style={styles.resultGlassCard}>
                <View style={styles.resultTopMeta}>
                  <View style={styles.resultMetaPill}>
                    <Text style={styles.resultMetaPillText}>{generatedImage.styleName}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setFullViewOpen(true)} activeOpacity={0.8}>
                    <Text style={styles.resultExpandText}>Full View ↗</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={styles.resultImageFrame}
                  onPress={() => setFullViewOpen(true)}
                  activeOpacity={0.92}
                >
                  <Image
                    source={{ uri: generatedImage.imageUrl }}
                    style={[styles.resultImage, { aspectRatio: generatedImage.ratioValue }]}
                    resizeMode="cover"
                    onLoadStart={() => setImageLoading(true)}
                    onLoadEnd={() => setImageLoading(false)}
                    onError={() => {
                      setImageLoading(false);
                      setImageFailed(true);
                    }}
                  />
                  {imageLoading && (
                    <View style={styles.imageSpinnerOverlay}>
                      <ActivityIndicator size="large" color="#4F46E5" />
                      <Text style={styles.imageSpinnerText}>Loading artwork...</Text>
                    </View>
                  )}
                  {imageFailed && (
                    <View style={styles.imageSpinnerOverlay}>
                      <Text style={styles.imageErrorText}>Preview network slow — tap Regenerate</Text>
                    </View>
                  )}
                </TouchableOpacity>

                <Text style={styles.resultPromptText} numberOfLines={2}>
                  “{generatedImage.prompt}”
                </Text>

                {Boolean(downloadNotice) && (
                  <View style={styles.savedNoticeGlass}>
                    <Text style={styles.savedNoticeText}>✓ {downloadNotice}</Text>
                  </View>
                )}

                <View style={styles.resultActionRow}>
                  <TouchableOpacity
                    style={styles.resultGlassActionBtn}
                    onPress={handleCopyUrl}
                    activeOpacity={0.82}
                  >
                    <Text style={styles.resultGlassActionText}>
                      {copiedLink ? '✓ Copied' : 'Copy Link'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.resultSaveBtn}
                    onPress={handleSaveImage}
                    disabled={downloading}
                    activeOpacity={0.86}
                  >
                    {downloading ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <Image
                          source={ICON_DOWNLOAD}
                          style={styles.saveIconWhite}
                          resizeMode="contain"
                        />
                        <Text style={styles.resultSaveBtnText}>Download</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>

          {/* BOTTOM FLOATING LIQUID GLASS INPUT + VOICE DOCK */}
          <View style={[styles.dockWrapper, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            {isListening && (
              <View style={styles.listeningBannerPill}>
                <View style={styles.listeningPulseDot} />
                <Text style={styles.listeningBannerText}>Listening... Tap mic again to stop</Text>
              </View>
            )}

            <View style={styles.liquidGlassDock}>
              <TouchableOpacity
                style={styles.dockPlusCircle}
                onPress={() => setIdeasModalOpen(true)}
                activeOpacity={0.8}
              >
                <Image source={ICON_PLUS} style={styles.dockPlusIcon} resizeMode="contain" />
              </TouchableOpacity>

              <TextInput
                style={styles.dockTextInput}
                multiline
                maxLength={500}
                placeholder={isListening ? 'Speak your visual prompt...' : 'Describe your image...'}
                placeholderTextColor="#475569"
                value={prompt}
                onChangeText={setPrompt}
              />

              <TouchableOpacity
                style={[styles.dockMicBtn, isListening && styles.dockMicBtnActive]}
                onPress={toggleListening}
                activeOpacity={0.82}
              >
                <Image
                  source={ICON_MIC}
                  style={[styles.dockMicIcon, isListening && styles.dockMicIconActive]}
                  resizeMode="contain"
                />
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.dockSendBtn,
                  (!prompt.trim() || generating) && styles.dockSendBtnSoft,
                ]}
                onPress={handleGenerateImage}
                disabled={generating}
                activeOpacity={0.86}
              >
                {generating ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Image
                    source={ICON_SPARKLES}
                    style={styles.dockSparklesIcon}
                    resizeMode="contain"
                  />
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>

      {/* FROSTED STYLE PICKER SHEET */}
      <Modal
        visible={styleModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setStyleModalOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setStyleModalOpen(false)}>
          <Pressable style={[styles.glassSheet, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Select Art Style</Text>
            {STYLE_PRESETS.map((preset) => {
              const active = preset.id === selectedStyle.id;
              return (
                <TouchableOpacity
                  key={preset.id}
                  style={[styles.sheetOptionRow, active && styles.sheetOptionRowActive]}
                  onPress={() => {
                    setSelectedStyle(preset);
                    setStyleModalOpen(false);
                  }}
                  activeOpacity={0.8}
                >
                  <View style={[styles.sheetColorOrb, { backgroundColor: preset.orbColor }]} />
                  <View style={styles.flex}>
                    <Text style={styles.sheetOptionName}>{preset.label}</Text>
                    <Text style={styles.sheetOptionDesc}>{preset.tagline}</Text>
                  </View>
                  {active && <Text style={styles.sheetCheck}>✓</Text>}
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>

      {/* FROSTED ASPECT RATIO SHEET */}
      <Modal
        visible={ratioModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setRatioModalOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setRatioModalOpen(false)}>
          <Pressable style={[styles.glassSheet, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Select Canvas Ratio</Text>
            {ASPECT_RATIOS.map((ratio) => {
              const active = ratio.id === selectedRatio.id;
              return (
                <TouchableOpacity
                  key={ratio.id}
                  style={[styles.sheetOptionRow, active && styles.sheetOptionRowActive]}
                  onPress={() => {
                    setSelectedRatio(ratio);
                    setRatioModalOpen(false);
                  }}
                  activeOpacity={0.8}
                >
                  <View style={styles.ratioPreviewFrameWrap}>
                    <View
                      style={[
                        styles.ratioPreviewFrame,
                        ratio.id === '16:9'
                          ? { width: 24, height: 14 }
                          : ratio.id === '9:16'
                          ? { width: 14, height: 24 }
                          : ratio.id === '4:3'
                          ? { width: 22, height: 17 }
                          : { width: 19, height: 19 },
                      ]}
                    />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.sheetOptionName}>{ratio.label}</Text>
                    <Text style={styles.sheetOptionDesc}>
                      {ratio.width} × {ratio.height} pixels
                    </Text>
                  </View>
                  {active && <Text style={styles.sheetCheck}>✓</Text>}
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>

      {/* "+" PROMPT IDEAS & SHORTCUTS SHEET */}
      <Modal
        visible={ideasModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIdeasModalOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setIdeasModalOpen(false)}>
          <Pressable style={[styles.glassSheet, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Prompt Inspirations</Text>
            {PROMPT_IDEAS.map((idea) => (
              <TouchableOpacity
                key={idea}
                style={styles.sheetOptionRow}
                onPress={() => {
                  setPrompt(idea);
                  setIdeasModalOpen(false);
                }}
                activeOpacity={0.8}
              >
                <Image source={ICON_SPARKLES} style={styles.ideaSparkleTint} resizeMode="contain" />
                <Text style={styles.ideaPromptText}>{idea}</Text>
              </TouchableOpacity>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {/* FULL-SCREEN IMAGE VIEW MODAL */}
      <Modal
        visible={fullViewOpen && Boolean(generatedImage)}
        transparent
        animationType="fade"
        onRequestClose={() => setFullViewOpen(false)}
      >
        <View style={styles.fullViewOverlay}>
          <TouchableOpacity
            style={[styles.fullViewCloseBtn, { top: Math.max(insets.top, 20) + 8 }]}
            onPress={() => setFullViewOpen(false)}
          >
            <Text style={styles.fullViewCloseText}>Close</Text>
          </TouchableOpacity>
          {generatedImage && (
            <Image
              source={{ uri: generatedImage.imageUrl }}
              style={styles.fullViewImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#CBD5E1',
  },
  flex: {
    flex: 1,
  },
  glassCanvasVeil: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(248, 250, 252, 0.14)',
  },
  topGlassBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 8,
  },
  topGlassCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.44)',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBackArrow: {
    fontSize: 24,
    fontWeight: '600',
    color: '#0F172A',
    marginTop: -2,
  },
  topGlassBadge: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.40)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.72)',
  },
  topGlassBadgeText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  topGlassPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 99,
    backgroundColor: 'rgba(255, 255, 255, 0.42)',
    borderWidth: 1.2,
    borderColor: 'rgba(255, 255, 255, 0.78)',
  },
  topGlassPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },

  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 28,
    paddingBottom: 24,
  },

  // GREETING BLOCK MATCHING MOCKUP
  greetingBlock: {
    marginBottom: 24,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  greetingHello: {
    fontSize: 30,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.5,
    textShadowColor: 'rgba(15, 23, 42, 0.22)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  avatarRing: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarMonogram: {
    fontSize: 15,
    fontWeight: '800',
    color: '#312E81',
  },
  greetingName: {
    fontSize: 30,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.5,
    textShadowColor: 'rgba(15, 23, 42, 0.22)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  greetingSub: {
    marginTop: 4,
    fontSize: 22,
    fontWeight: '300',
    color: 'rgba(255, 255, 255, 0.94)',
    letterSpacing: -0.3,
    textShadowColor: 'rgba(15, 23, 42, 0.16)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },

  // BENTO FROSTED GLASS TILES
  bentoRow: {
    flexDirection: 'row',
    gap: 12,
  },
  glassTileLeft: {
    flex: 1,
    minHeight: 196,
    borderRadius: 26,
    padding: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.44)',
    borderWidth: 1.3,
    borderColor: 'rgba(255, 255, 255, 0.78)',
    shadowColor: '#334155',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 4,
    justifyContent: 'space-between',
  },
  glassTileRight: {
    flex: 1,
    minHeight: 196,
    borderRadius: 26,
    padding: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.50)',
    borderWidth: 1.3,
    borderColor: 'rgba(255, 255, 255, 0.84)',
    shadowColor: '#334155',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 4,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  iridescentWarmGlow: {
    position: 'absolute',
    right: -24,
    bottom: 12,
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
  },
  tileTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 6,
  },
  tileHeading: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    lineHeight: 20,
  },
  tileMiniGlassIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileMiniIconImg: {
    width: 16,
    height: 16,
  },
  tileBodyMuted: {
    fontSize: 13,
    lineHeight: 18,
    color: '#475569',
    marginTop: 6,
  },
  tileBodyStrong: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  orbDecorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  glassOrbRing: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.78)',
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassOrbDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  glassOrbSolid: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255, 255, 255, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassOrbTag: {
    fontSize: 13,
    fontWeight: '800',
    color: '#334155',
  },
  tileBigValue: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 4,
  },
  innerFloatCard: {
    marginTop: 10,
    borderRadius: 16,
    padding: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.96)',
  },
  innerFloatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  innerFloatTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  greenDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#22C55E',
  },
  innerFloatSub: {
    marginTop: 2,
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '500',
  },

  dotIndicatorRow: {
    alignItems: 'center',
    marginTop: 16,
  },
  dotIndicatorActive: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },

  // GENERATING & RESULT GLASS CARDS
  glassStatusCard: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 22,
    padding: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.62)',
    borderWidth: 1.3,
    borderColor: 'rgba(255, 255, 255, 0.88)',
  },
  glassStatusTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  glassStatusSub: {
    marginTop: 2,
    fontSize: 12.5,
    color: '#475569',
  },
  resultGlassCard: {
    marginTop: 16,
    borderRadius: 26,
    padding: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.56)',
    borderWidth: 1.4,
    borderColor: 'rgba(255, 255, 255, 0.88)',
    shadowColor: '#1E293B',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 22,
    elevation: 5,
  },
  resultTopMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  resultMetaPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  resultMetaPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#312E81',
  },
  resultExpandText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E293B',
  },
  resultImageFrame: {
    width: '100%',
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
    minHeight: 200,
    justifyContent: 'center',
    alignItems: 'center',
  },
  resultImage: {
    width: '100%',
    borderRadius: 20,
  },
  imageSpinnerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(248, 250, 252, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  imageSpinnerText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  imageErrorText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#DC2626',
    paddingHorizontal: 16,
    textAlign: 'center',
  },
  resultPromptText: {
    marginTop: 10,
    fontSize: 13,
    color: '#334155',
    fontWeight: '500',
    paddingHorizontal: 2,
  },
  savedNoticeGlass: {
    marginTop: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(236, 253, 245, 0.9)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  savedNoticeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#047857',
  },
  resultActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  resultGlassActionBtn: {
    flex: 1,
    height: 44,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderWidth: 1.2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultGlassActionText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  resultSaveBtn: {
    flex: 1.15,
    height: 44,
    borderRadius: 16,
    backgroundColor: '#1E1B4B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  saveIconWhite: {
    width: 16,
    height: 16,
    tintColor: '#FFFFFF',
  },
  resultSaveBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // FLOATING BOTTOM LIQUID GLASS DOCK
  dockWrapper: {
    paddingHorizontal: 14,
    paddingTop: 6,
  },
  listeningBannerPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(254, 226, 226, 0.94)',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 99,
    marginBottom: 8,
  },
  listeningPulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#DC2626',
  },
  listeningBannerText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B91C1C',
  },
  liquidGlassDock: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 34,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.94)',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 22,
    elevation: 10,
    gap: 8,
  },
  dockPlusCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.80)',
    borderWidth: 1,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockPlusIcon: {
    width: 20,
    height: 20,
  },
  dockTextInput: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
    maxHeight: 88,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  dockMicBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockMicBtnActive: {
    backgroundColor: '#EF4444',
  },
  dockMicIcon: {
    width: 20,
    height: 20,
    tintColor: '#1E293B',
  },
  dockMicIconActive: {
    tintColor: '#FFFFFF',
  },
  dockSendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#1E1B4B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dockSendBtnSoft: {
    backgroundColor: 'rgba(30, 27, 75, 0.65)',
  },
  dockSparklesIcon: {
    width: 19,
    height: 19,
    tintColor: '#FFFFFF',
  },

  // MODALS
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    justifyContent: 'flex-end',
  },
  glassSheet: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 12,
    borderTopWidth: 1.5,
    borderColor: '#FFFFFF',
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
    color: '#0F172A',
    marginBottom: 12,
  },
  sheetOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 16,
    marginBottom: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sheetOptionRowActive: {
    backgroundColor: '#EEF2FF',
    borderColor: '#A5B4FC',
  },
  sheetColorOrb: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  sheetOptionName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  sheetOptionDesc: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  sheetCheck: {
    fontSize: 16,
    fontWeight: '800',
    color: '#4F46E5',
  },
  ratioPreviewFrameWrap: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratioPreviewFrame: {
    borderWidth: 2,
    borderColor: '#4F46E5',
    borderRadius: 4,
    backgroundColor: 'rgba(99, 102, 241, 0.14)',
  },
  ideaSparkleTint: {
    width: 18,
    height: 18,
    tintColor: '#6D28D9',
  },
  ideaPromptText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#1E293B',
    lineHeight: 19,
  },
  fullViewOverlay: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullViewCloseBtn: {
    position: 'absolute',
    right: 20,
    zIndex: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 99,
  },
  fullViewCloseText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  fullViewImage: {
    width: '94%',
    height: '82%',
  },
});
