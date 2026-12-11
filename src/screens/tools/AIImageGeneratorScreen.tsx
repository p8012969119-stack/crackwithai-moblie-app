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
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { aiApi } from '../../api/aiApi';
import { useSpeechToText } from '../../hooks/useSpeechToText';
import { useAuth } from '../../store/AuthContext';
import { copyToClipboard } from '../../utils/clipboard';
import { downloadImageAsset } from '../../utils/codeFileExport';
import {
  ICON_DOWNLOAD,
  ICON_SPARKLES,
  TOOL_THEME,
  ToolBottomInputBar,
  ToolTopBar,
} from './AiToolChrome';

const ICON_PALETTE: ImageSourcePropType = require('../../assets/glass-icons/palette.png');
const ICON_RATIO: ImageSourcePropType = require('../../assets/glass-icons/ratio.png');

interface StylePreset {
  id: string;
  label: string;
  tagline: string;
  orbColor: string;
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
  { id: 'Photorealistic', label: 'Photorealistic', tagline: 'DSLR studio depth & realism', orbColor: '#6D28D9' },
  { id: '3D Render', label: '3D Render', tagline: 'Octane glossy render & depth', orbColor: '#0EA5E9' },
  { id: 'Anime', label: 'Anime', tagline: 'Vibrant illustrated frames', orbColor: '#EC4899' },
  { id: 'Cyberpunk', label: 'Cyberpunk', tagline: 'Neon lights & synth glow', orbColor: '#8B5CF6' },
  { id: 'Cinematic', label: 'Cinematic', tagline: '35mm film color grade', orbColor: '#F59E0B' },
  { id: 'Digital Art', label: 'Digital Art', tagline: 'Detailed concept painting', orbColor: '#10B981' },
];

const ASPECT_RATIOS: AspectSpec[] = [
  { id: '1:1', label: '1:1 Square • 8K HD', shortLabel: 'Square', width: 1024, height: 1024, ratioValue: 1 },
  { id: '16:9', label: '16:9 Wide • Cinema', shortLabel: 'Landscape', width: 1280, height: 720, ratioValue: 16 / 9 },
  { id: '9:16', label: '9:16 Story • Vertical', shortLabel: 'Portrait', width: 720, height: 1280, ratioValue: 9 / 16 },
  { id: '4:3', label: '4:3 Classic • Editorial', shortLabel: 'Classic', width: 1024, height: 768, ratioValue: 4 / 3 },
];

const PROMPT_IDEAS = [
  'Futuristic electric supercar in neon rain',
  'Minimalist 3D astronaut floating in space',
  'Serene mountain cabin at golden sunrise',
  'Studio product shot of sleek headphones',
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
      Alert.alert('Describe Your Image', 'Enter a visual prompt below or tap the mic icon to speak.');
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
      const slug =
        generatedImage.prompt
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

  const handleReset = () => {
    stopListening();
    setPrompt('');
    setGeneratedImage(null);
    setDownloadNotice(null);
    setImageFailed(false);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      <ToolTopBar
        title="AI Image Studio"
        onBack={handleGoBack}
        onReset={handleReset}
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
          {/* EDITORIAL GREETING */}
          <View style={styles.greetingCard}>
            <View style={styles.greetingRow}>
              <Text style={styles.greetingHello}>Hello, </Text>
              <View style={styles.avatarRing}>
                {userAvatarUri ? (
                  <Image source={{ uri: userAvatarUri }} style={styles.avatarImg} />
                ) : (
                  <Text style={styles.avatarLetter}>{firstName.charAt(0).toUpperCase()}</Text>
                )}
              </View>
              <Text style={styles.greetingName} numberOfLines={1}>
                {' '}{firstName}
              </Text>
            </View>
            <Text style={styles.greetingSub}>
              Pick a style and canvas size, then describe your visual below.
            </Text>
          </View>

          {/* 2-COLUMN WHITE STUDIO CONTROLS */}
          <View style={styles.bentoRow}>
            <TouchableOpacity
              style={styles.studioTile}
              onPress={() => setStyleModalOpen(true)}
              activeOpacity={0.85}
            >
              <View style={styles.tileTopRow}>
                <Text style={styles.tileLabel}>Art Style</Text>
                <View style={styles.tileIconBadge}>
                  <Image source={ICON_PALETTE} style={styles.tileIconImg} resizeMode="contain" />
                </View>
              </View>

              <Text style={styles.tilePrimaryVal} numberOfLines={1}>
                {selectedStyle.label}
              </Text>

              <View style={styles.tileFooterTag}>
                <View style={[styles.orbDot, { backgroundColor: selectedStyle.orbColor }]} />
                <Text style={styles.tileFooterText}>Tap to change</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.studioTile}
              onPress={() => setRatioModalOpen(true)}
              activeOpacity={0.85}
            >
              <View style={styles.tileTopRow}>
                <Text style={styles.tileLabel}>Canvas Ratio</Text>
                <View style={styles.tileIconBadge}>
                  <Image source={ICON_RATIO} style={styles.tileIconImg} resizeMode="contain" />
                </View>
              </View>

              <Text style={styles.tilePrimaryVal}>{selectedRatio.id}</Text>

              <View style={styles.tileFooterTag}>
                <View style={styles.greenDot} />
                <Text style={styles.tileFooterText}>
                  {selectedRatio.shortLabel} • 8K
                </Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* QUICK VISUAL IDEAS (when idle) */}
          {!generatedImage && !generating && (
            <View style={styles.emptyStageBox}>
              <Text style={styles.quickTitle}>Try an idea or speak below</Text>
              <View style={styles.ideaWrap}>
                {PROMPT_IDEAS.map((idea) => (
                  <TouchableOpacity
                    key={idea}
                    style={styles.ideaChip}
                    onPress={() => setPrompt(idea)}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.ideaChipText}>{idea}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {/* LOADING CARD */}
          {generating && (
            <View style={styles.generatingCard}>
              <ActivityIndicator size="small" color={TOOL_THEME.violet} />
              <View style={styles.flex}>
                <Text style={styles.generatingTitle}>Creating {selectedStyle.label} Artwork</Text>
                <Text style={styles.generatingSub}>
                  Rendering {selectedRatio.id} canvas ({selectedRatio.width}×{selectedRatio.height})...
                </Text>
              </View>
            </View>
          )}

          {/* GENERATED IMAGE OUTPUT CARD */}
          {generatedImage && (
            <View style={styles.resultCard}>
              <View style={styles.resultTopMeta}>
                <View style={styles.resultStyleBadge}>
                  <Text style={styles.resultStyleBadgeText}>{generatedImage.styleName}</Text>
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
                    <ActivityIndicator size="large" color={TOOL_THEME.violet} />
                    <Text style={styles.imageSpinnerText}>Loading artwork...</Text>
                  </View>
                )}
                {imageFailed && (
                  <View style={styles.imageSpinnerOverlay}>
                    <Text style={styles.imageErrorText}>Preview network slow — try regenerating</Text>
                  </View>
                )}
              </TouchableOpacity>

              <Text style={styles.resultPromptText} numberOfLines={2}>
                “{generatedImage.prompt}”
              </Text>

              {Boolean(downloadNotice) && (
                <View style={styles.savedNoticeBanner}>
                  <Text style={styles.savedNoticeText}>✓ {downloadNotice}</Text>
                </View>
              )}

              <View style={styles.resultActionRow}>
                <TouchableOpacity
                  style={styles.copyLinkBtn}
                  onPress={() => {
                    copyToClipboard(generatedImage.imageUrl, 'Image Link');
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 1800);
                  }}
                  activeOpacity={0.82}
                >
                  <Text style={styles.copyLinkBtnText}>
                    {copiedLink ? '✓ Copied' : 'Copy Link'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.downloadBtn}
                  onPress={handleSaveImage}
                  disabled={downloading}
                  activeOpacity={0.86}
                >
                  {downloading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Image source={ICON_DOWNLOAD} style={styles.downloadIconWhite} resizeMode="contain" />
                      <Text style={styles.downloadBtnText}>Download</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          )}
        </ScrollView>

        {/* UNIFIED BOTTOM FLOATING WHITE/VIOLET INPUT BAR WITH MIC LOGO */}
        <ToolBottomInputBar
          value={prompt}
          onChangeText={setPrompt}
          placeholder="Describe your image..."
          isListening={isListening}
          onToggleListening={toggleListening}
          onSubmit={handleGenerateImage}
          loading={generating}
          onPressPlus={() => setIdeasModalOpen(true)}
          submitIcon={ICON_SPARKLES}
          maxLength={500}
          bottomInset={insets.bottom}
        />
      </KeyboardAvoidingView>

      {/* STYLE PICKER MODAL */}
      <Modal
        visible={styleModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setStyleModalOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setStyleModalOpen(false)}>
          <Pressable style={[styles.sheetCard, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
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

      {/* RATIO PICKER MODAL */}
      <Modal
        visible={ratioModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setRatioModalOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setRatioModalOpen(false)}>
          <Pressable style={[styles.sheetCard, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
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
                    <Text style={styles.sheetOptionDesc}>{ratio.width} × {ratio.height} pixels</Text>
                  </View>
                  {active && <Text style={styles.sheetCheck}>✓</Text>}
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>

      {/* IDEAS MODAL */}
      <Modal
        visible={ideasModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIdeasModalOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setIdeasModalOpen(false)}>
          <Pressable style={[styles.sheetCard, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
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
              >
                <Image source={ICON_SPARKLES} style={styles.ideaSparkleTint} resizeMode="contain" />
                <Text style={styles.ideaPromptText}>{idea}</Text>
              </TouchableOpacity>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {/* FULL-SCREEN VIEW MODAL */}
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
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  greetingHello: {
    fontSize: 23,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
  },
  avatarRing: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: TOOL_THEME.violet,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarLetter: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  greetingName: {
    fontSize: 23,
    fontWeight: '900',
    color: TOOL_THEME.violet,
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
  studioTile: {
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
  tileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tileLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: TOOL_THEME.textMuted,
  },
  tileIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: TOOL_THEME.violetLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileIconImg: {
    width: 16,
    height: 16,
  },
  tilePrimaryVal: {
    fontSize: 17,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
  },
  tileFooterTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  orbDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  greenDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#22C55E',
  },
  tileFooterText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: TOOL_THEME.textMuted,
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
  ideaWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  ideaChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
  },
  ideaChipText: {
    fontSize: 12.5,
    color: TOOL_THEME.violetText,
    fontWeight: '600',
  },

  generatingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 18,
    padding: 16,
    backgroundColor: TOOL_THEME.violetLight,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
  },
  generatingTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
  },
  generatingSub: {
    marginTop: 2,
    fontSize: 12.5,
    color: TOOL_THEME.textSecondary,
  },

  resultCard: {
    borderRadius: 20,
    padding: 14,
    backgroundColor: TOOL_THEME.card,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  resultTopMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  resultStyleBadge: {
    backgroundColor: TOOL_THEME.violetLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
  },
  resultStyleBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: TOOL_THEME.violet,
  },
  resultExpandText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: TOOL_THEME.violet,
  },
  resultImageFrame: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: TOOL_THEME.surface,
    minHeight: 200,
    justifyContent: 'center',
    alignItems: 'center',
  },
  resultImage: {
    width: '100%',
    borderRadius: 16,
  },
  imageSpinnerOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(248, 250, 252, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  imageSpinnerText: {
    fontSize: 13,
    fontWeight: '600',
    color: TOOL_THEME.textSecondary,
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
    color: TOOL_THEME.textSecondary,
    fontWeight: '500',
  },
  savedNoticeBanner: {
    marginTop: 8,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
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
  copyLinkBtn: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: TOOL_THEME.violetLight,
    borderWidth: 1.5,
    borderColor: TOOL_THEME.violetBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyLinkBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: TOOL_THEME.violet,
  },
  downloadBtn: {
    flex: 1.15,
    height: 44,
    borderRadius: 14,
    backgroundColor: TOOL_THEME.violet,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    shadowColor: TOOL_THEME.violet,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 6,
    elevation: 3,
  },
  downloadIconWhite: {
    width: 16,
    height: 16,
    tintColor: '#FFFFFF',
  },
  downloadBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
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
    paddingHorizontal: 12,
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
  sheetColorOrb: {
    width: 26,
    height: 26,
    borderRadius: 13,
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
  ratioPreviewFrameWrap: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratioPreviewFrame: {
    borderWidth: 2,
    borderColor: TOOL_THEME.violet,
    borderRadius: 4,
    backgroundColor: TOOL_THEME.violetPill,
  },
  ideaSparkleTint: {
    width: 18,
    height: 18,
    tintColor: TOOL_THEME.violet,
  },
  ideaPromptText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: TOOL_THEME.textPrimary,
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
    borderRadius: 14,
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
