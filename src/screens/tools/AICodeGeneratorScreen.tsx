import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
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
import { WebView } from 'react-native-webview';
import { aiApi } from '../../api/aiApi';
import { useSpeechToText } from '../../hooks/useSpeechToText';
import { copyToClipboard } from '../../utils/clipboard';
import { downloadCodeFile, shareCodeSnippet } from '../../utils/codeFileExport';
import {
  ICON_SPARKLES,
  TOOL_THEME,
  ToolBottomInputBar,
  ToolTopBar,
} from './AiToolChrome';
import {
  CODE_LANGUAGES,
  CODE_TOKEN_COLORS,
  CodeLanguageSpec,
  HERO_CODE_GENERATOR_BANNER,
  getCodeLanguageSpec,
  tokenizeCodeLine,
} from './codeGeneratorConfig';

interface GeneratedCodeState {
  code: string;
  output: string;
  explanation?: string;
  fileName: string;
  language: string;
}

const MAX_PROMPT_LENGTH = 500;

const QUICK_IDEAS = [
  'Create a simple calculator',
  'Generate a login form',
  'Build a REST API endpoint',
  'Sort an array efficiently',
];

const buildJsSandboxHtml = (code: string) => {
  const escapedCode = JSON.stringify(String(code || ''));
  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8" /></head>
<body>
<script>
(function() {
  var logs = [];
  var formatArg = function(v) {
    if (typeof v === 'object' && v !== null) {
      try { return JSON.stringify(v, null, 2); } catch (e) { return String(v); }
    }
    return String(v);
  };
  var origLog = console.log;
  var origErr = console.error;
  console.log = function() {
    var line = Array.prototype.slice.call(arguments).map(formatArg).join(' ');
    logs.push(line);
    if (origLog) origLog.apply(console, arguments);
  };
  console.error = function() {
    var line = 'ERROR: ' + Array.prototype.slice.call(arguments).map(formatArg).join(' ');
    logs.push(line);
    if (origErr) origErr.apply(console, arguments);
  };
  try {
    var fn = new Function(${escapedCode});
    var ret = fn();
    if (ret !== undefined && logs.length === 0) {
      logs.push(formatArg(ret));
    }
    window.ReactNativeWebView.postMessage(JSON.stringify({ ok: true, output: logs.join('\\n') || '(Executed cleanly with no console output)' }));
  } catch (err) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ ok: false, output: (logs.length ? logs.join('\\n') + '\\n' : '') + 'Runtime Error: ' + (err && err.message ? err.message : String(err)) }));
  }
})();
</script>
</body>
</html>`;
};

export const AICodeGeneratorScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const scrollViewRef = useRef<ScrollView>(null);

  const [selectedLang, setSelectedLang] = useState<CodeLanguageSpec>(CODE_LANGUAGES[0]);
  const [languageModalVisible, setLanguageModalVisible] = useState(false);
  const [ideasModalVisible, setIdeasModalVisible] = useState(false);
  const [previewModalVisible, setPreviewModalVisible] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedOutput, setCopiedOutput] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const [liveJsOutput, setLiveJsOutput] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'preview' | 'notes'>('preview');
  const [result, setResult] = useState<GeneratedCodeState | null>(null);

  const { isListening, toggleListening, stopListening } = useSpeechToText({
    getCurrentText: () => prompt,
    onTextReceived: (text) => setPrompt(text.slice(0, MAX_PROMPT_LENGTH)),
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
      if (languageModalVisible || ideasModalVisible) {
        setLanguageModalVisible(false);
        setIdeasModalVisible(false);
        return true;
      }
      if (previewModalVisible) {
        setPreviewModalVisible(false);
        return true;
      }
      handleGoBack();
      return true;
    });
    return () => sub.remove();
  }, [languageModalVisible, ideasModalVisible, previewModalVisible]);

  const activeLangSpec = useMemo(
    () => getCodeLanguageSpec(result?.language || selectedLang.name),
    [result?.language, selectedLang.name],
  );

  const codeLines = useMemo(
    () => (result?.code ? String(result.code).split(/\r?\n/) : []),
    [result?.code],
  );

  const handleSelectLanguage = (spec: CodeLanguageSpec) => {
    setSelectedLang(spec);
    setLanguageModalVisible(false);
    setDownloadNotice(null);
    setLiveJsOutput(null);
  };

  const handleGenerateCode = async () => {
    stopListening();
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      Alert.alert('Describe Your Code', 'Enter a prompt below or tap the mic icon to speak.');
      return;
    }

    setGenerating(true);
    setDownloadNotice(null);
    setLiveJsOutput(null);

    try {
      const res = await aiApi.generateCode(cleanPrompt, {
        language: selectedLang.name,
        framework: selectedLang.framework,
      });

      if (res?.success && res.data?.code) {
        setResult({
          code: res.data.code,
          output: res.data.output || selectedLang.starterOutput,
          explanation: res.data.explanation,
          fileName: res.data.fileName || `generated.${selectedLang.ext}`,
          language: res.data.language || selectedLang.name,
        });
        setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 140);
      } else {
        Alert.alert('Generation Failed', 'Could not generate code. Please try again.');
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Unable to generate code right now.');
    } finally {
      setGenerating(false);
    }
  };

  const handleCopyCode = () => {
    if (!result?.code) return;
    copyToClipboard(result.code, 'Code');
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleDownload = async () => {
    if (!result?.code?.trim() || downloading) return;
    setDownloading(true);
    try {
      const saved = await downloadCodeFile({
        code: result.code,
        fileName: result.fileName,
        mimeType: activeLangSpec.mimeType,
        fallbackExt: activeLangSpec.ext,
      });

      if (saved.savedToDevice) {
        setDownloadNotice(`Saved to ${saved.locationLabel}`);
        Alert.alert(
          'File Downloaded',
          `${saved.fileName} was saved to your phone (${saved.locationLabel}).`,
          [
            { text: 'OK', style: 'default' },
            {
              text: 'Share File',
              onPress: () => {
                void shareCodeSnippet(saved.fileName, result.code);
              },
            },
          ],
        );
      } else {
        setDownloadNotice(`Prepared ${saved.fileName}`);
      }
    } catch (err: any) {
      Alert.alert('Download Failed', err?.message || 'Could not export the code file.');
    } finally {
      setDownloading(false);
    }
  };

  const handleReset = () => {
    stopListening();
    setPrompt('');
    setDownloadNotice(null);
    setLiveJsOutput(null);
    setResult(null);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      <ToolTopBar
        title="AI Code Generator"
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
          {/* HERO BANNER CARD */}
          <View style={styles.heroCard}>
            <Image
              source={HERO_CODE_GENERATOR_BANNER}
              style={styles.heroArtwork}
              resizeMode="cover"
            />
            <View style={styles.heroLeftOverlay} />
            <View style={styles.heroContent}>
              <Text style={styles.heroTitle}>
                <Text style={styles.heroTitleDark}>Code </Text>
                <Text style={styles.heroTitlePurple}>Generator</Text>
              </Text>
              <Text style={styles.heroSubtitle}>
                Describe what you need,{'\n'}and let AI write clean code!
              </Text>
              <View style={styles.heroAccentLine} />
            </View>
          </View>

          {/* LANGUAGE SELECTOR CARD */}
          <TouchableOpacity
            style={styles.langSelectorCard}
            onPress={() => setLanguageModalVisible(true)}
            activeOpacity={0.85}
          >
            <View style={[styles.langLogoBadge, { backgroundColor: selectedLang.badgeBg }]}>
              <Image source={selectedLang.logo} style={styles.langLogoImg} resizeMode="contain" />
            </View>
            <View style={styles.langSelectorTextWrap}>
              <Text style={styles.langSelectorLabel}>Select Language</Text>
              <View style={styles.langValueRow}>
                <Text style={styles.langSelectorValue}>{selectedLang.name}</Text>
                <View style={styles.extPill}>
                  <Text style={styles.extPillText}>.{selectedLang.ext}</Text>
                </View>
              </View>
            </View>
            <View style={styles.chevronCircle}>
              <Text style={styles.chevronText}>⌄</Text>
            </View>
          </TouchableOpacity>

          {/* QUICK PROMPT IDEAS (when empty / pre-generation) */}
          {!result && !generating && (
            <View style={styles.emptyStageBox}>
              <Text style={styles.quickTitle}>Try an idea or speak below</Text>
              <View style={styles.ideaWrap}>
                {QUICK_IDEAS.map((idea) => (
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
          {generating && !result && (
            <View style={styles.generatingCard}>
              <ActivityIndicator size="small" color={TOOL_THEME.violet} />
              <Text style={styles.generatingCardText}>
                Generating clean {selectedLang.name} code...
              </Text>
            </View>
          )}

          {/* GENERATED CODE CARD (shown only after Generate is tapped) */}
          {result && (
            <View style={styles.outputCard}>
              <View style={styles.outputHeaderRow}>
                <View style={styles.outputHeaderLeft}>
                  <Text style={styles.codeBracketIcon}>{'</>'}</Text>
                  <Text style={styles.outputTitle}>Generated Code</Text>
                </View>

                <View style={[styles.readyPill, generating && styles.readyPillBusy]}>
                  <View style={[styles.readyCheckCircle, generating && styles.readyCheckBusy]}>
                    <Text style={styles.readyCheckMark}>{generating ? '•' : '✓'}</Text>
                  </View>
                  <Text style={[styles.readyText, generating && styles.readyTextBusy]}>
                    {generating ? 'Updating' : 'Ready!'}
                  </Text>
                </View>
              </View>

              <View style={styles.codeEditorShell}>
                <View style={styles.codeEditorTopBar}>
                  <View style={styles.fileChipDark}>
                    <Text style={styles.fileChipDarkText} numberOfLines={1}>
                      {result.fileName}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={[styles.copyPill, copiedCode && styles.copyPillDone]}
                    onPress={handleCopyCode}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.copyPillText}>{copiedCode ? '✓ Copied' : '⧉ Copy'}</Text>
                  </TouchableOpacity>
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={true}
                  contentContainerStyle={styles.codeScrollHorizontal}
                >
                  <View style={styles.codeLinesColumn}>
                    {codeLines.map((line, idx) => {
                      const tokens = tokenizeCodeLine(line);
                      return (
                        <View key={`${idx}-${line.length}`} style={styles.codeLineRow}>
                          <Text style={styles.lineNumberText}>{idx + 1}</Text>
                          <Text style={styles.codeLineText} selectable>
                            {tokens.map((tok, tokIdx) => (
                              <Text
                                key={tokIdx}
                                style={[
                                  styles.codeTokenBase,
                                  { color: CODE_TOKEN_COLORS[tok.kind] },
                                  tok.kind === 'keyword' && styles.tokenKeyword,
                                ]}
                              >
                                {tok.text}
                              </Text>
                            ))}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </ScrollView>
              </View>

              {Boolean(result.output) && (
                <View style={styles.outputStrip}>
                  <Text style={styles.outputStripLabel}>OUTPUT</Text>
                  <Text style={styles.outputStripText} numberOfLines={2}>
                    {result.output}
                  </Text>
                </View>
              )}

              {Boolean(downloadNotice) && (
                <View style={styles.downloadBanner}>
                  <Text style={styles.downloadBannerText}>✓ {downloadNotice}</Text>
                </View>
              )}

              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.downloadBtn}
                  onPress={handleDownload}
                  disabled={downloading}
                  activeOpacity={0.85}
                >
                  {downloading ? (
                    <ActivityIndicator size="small" color={TOOL_THEME.violet} />
                  ) : (
                    <>
                      <Text style={styles.downloadBtnIcon}>↓</Text>
                      <Text style={styles.downloadBtnText}>Download</Text>
                    </>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.previewBtn}
                  onPress={() => {
                    setPreviewTab('preview');
                    setLiveJsOutput(null);
                    setPreviewModalVisible(true);
                  }}
                  activeOpacity={0.88}
                >
                  <Text style={styles.previewBtnIcon}>◉</Text>
                  <Text style={styles.previewBtnText}>Preview</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </ScrollView>

        {/* UNIFIED BOTTOM FLOATING WHITE/VIOLET INPUT BAR WITH MIC LOGO */}
        <ToolBottomInputBar
          value={prompt}
          onChangeText={setPrompt}
          placeholder={`Describe ${selectedLang.name} code...`}
          isListening={isListening}
          onToggleListening={toggleListening}
          onSubmit={handleGenerateCode}
          loading={generating}
          onPressPlus={() => setIdeasModalVisible(true)}
          submitIcon={ICON_SPARKLES}
          maxLength={MAX_PROMPT_LENGTH}
          bottomInset={insets.bottom}
        />
      </KeyboardAvoidingView>

      {/* LANGUAGE PICKER MODAL */}
      <Modal
        visible={languageModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setLanguageModalVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setLanguageModalVisible(false)}
        >
          <Pressable
            style={[styles.sheetContainer, { paddingBottom: insets.bottom + 18 }]}
            onPress={() => {}}
          >
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Select Programming Language</Text>
              <TouchableOpacity onPress={() => setLanguageModalVisible(false)}>
                <Text style={styles.sheetClose}>Close</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.langListScroll} showsVerticalScrollIndicator={false}>
              {CODE_LANGUAGES.map((lang) => {
                const active = lang.id === selectedLang.id;
                return (
                  <TouchableOpacity
                    key={lang.id}
                    style={[styles.langOptionRow, active && styles.langOptionRowActive]}
                    onPress={() => handleSelectLanguage(lang)}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.langOptionLogoBox, { backgroundColor: lang.badgeBg }]}>
                      <Image source={lang.logo} style={styles.langOptionLogoImg} resizeMode="contain" />
                    </View>
                    <View style={styles.langOptionMeta}>
                      <View style={styles.langOptionTitleRow}>
                        <Text style={styles.langOptionName}>{lang.name}</Text>
                        <View style={styles.langOptionExtPill}>
                          <Text style={styles.langOptionExtText}>.{lang.ext}</Text>
                        </View>
                      </View>
                      <Text style={styles.langOptionTagline}>{lang.tagline}</Text>
                    </View>
                    {active && (
                      <View style={styles.langOptionCheck}>
                        <Text style={styles.langOptionCheckText}>✓</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* "+" QUICK CODE PROMPTS MODAL */}
      <Modal
        visible={ideasModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setIdeasModalVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setIdeasModalVisible(false)}
        >
          <Pressable
            style={[styles.sheetContainer, { paddingBottom: insets.bottom + 18 }]}
            onPress={() => {}}
          >
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Code Prompt Ideas</Text>
            <View style={styles.sheetIdeasList}>
              {QUICK_IDEAS.map((idea) => (
                <TouchableOpacity
                  key={idea}
                  style={styles.langOptionRow}
                  onPress={() => {
                    setPrompt(idea);
                    setIdeasModalVisible(false);
                  }}
                >
                  <Text style={styles.ideaOptionText}>{idea}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* LIVE OUTPUT & PREVIEW MODAL */}
      <Modal
        visible={previewModalVisible && Boolean(result)}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setPreviewModalVisible(false)}
      >
        {result ? (
          <SafeAreaView style={styles.previewScreen} edges={['top', 'bottom']}>
            <View style={styles.previewHeader}>
              <View style={styles.previewTitleRow}>
                <Image source={activeLangSpec.logo} style={styles.previewLogoSmall} resizeMode="contain" />
                <View>
                  <Text style={styles.previewHeaderTitle}>
                    {activeLangSpec.previewMode === 'html' ? 'Live Web Preview' : 'Code Output & Preview'}
                  </Text>
                  <Text style={styles.previewHeaderSub}>
                    {result.fileName} • {activeLangSpec.name}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.previewCloseBtn}
                onPress={() => setPreviewModalVisible(false)}
              >
                <Text style={styles.previewCloseText}>Done</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.previewTabsRow}>
              <TouchableOpacity
                style={[styles.previewTabBtn, previewTab === 'preview' && styles.previewTabActive]}
                onPress={() => setPreviewTab('preview')}
              >
                <Text
                  style={[styles.previewTabText, previewTab === 'preview' && styles.previewTabTextActive]}
                >
                  {activeLangSpec.previewMode === 'html' ? 'Live UI Render' : 'Console Output'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.previewTabBtn, previewTab === 'notes' && styles.previewTabActive]}
                onPress={() => setPreviewTab('notes')}
              >
                <Text style={[styles.previewTabText, previewTab === 'notes' && styles.previewTabTextActive]}>
                  Architecture & Notes
                </Text>
              </TouchableOpacity>
            </View>

            {previewTab === 'preview' ? (
              activeLangSpec.previewMode === 'html' ? (
                <View style={styles.webViewWrap}>
                  <WebView
                    originWhitelist={['*']}
                    source={{ html: result.code }}
                    javaScriptEnabled
                    domStorageEnabled
                    style={styles.flex}
                  />
                </View>
              ) : (
                <ScrollView style={styles.consoleScroll} contentContainerStyle={styles.consoleContent}>
                  {activeLangSpec.previewMode === 'js' && (
                    <View style={{ height: 0, width: 0, overflow: 'hidden' }}>
                      <WebView
                        originWhitelist={['*']}
                        source={{ html: buildJsSandboxHtml(result.code) }}
                        javaScriptEnabled
                        onMessage={(event) => {
                          try {
                            const data = JSON.parse(event.nativeEvent.data);
                            if (data?.output) {
                              setLiveJsOutput(String(data.output));
                            }
                          } catch {}
                        }}
                      />
                    </View>
                  )}

                  <View style={styles.consoleCard}>
                    <View style={styles.consoleCardTop}>
                      <View style={styles.consoleDotsRow}>
                        <View style={[styles.consoleDot, { backgroundColor: '#EF4444' }]} />
                        <View style={[styles.consoleDot, { backgroundColor: '#F59E0B' }]} />
                        <View style={[styles.consoleDot, { backgroundColor: '#10B981' }]} />
                        <Text style={styles.consoleHeading}>
                          {activeLangSpec.previewMode === 'js' ? 'LIVE JS EXECUTION' : `${activeLangSpec.name.toUpperCase()} OUTPUT`}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => {
                          const out = liveJsOutput || result.output || '(No output available)';
                          copyToClipboard(out, 'Output');
                          setCopiedOutput(true);
                          setTimeout(() => setCopiedOutput(false), 1800);
                        }}
                      >
                        <Text style={styles.consoleCopyText}>{copiedOutput ? '✓ Copied' : 'Copy'}</Text>
                      </TouchableOpacity>
                    </View>
                    <Text style={styles.consoleStdout} selectable>
                      {liveJsOutput || result.output || 'Execution ready.'}
                    </Text>
                  </View>

                  <View style={styles.sourceSummaryCard}>
                    <Text style={styles.sourceSummaryTitle}>File Details</Text>
                    <Text style={styles.sourceSummaryLine}>File Name: {result.fileName}</Text>
                    <Text style={styles.sourceSummaryLine}>Language: {activeLangSpec.name}</Text>
                    <Text style={styles.sourceSummaryLine}>Lines: {codeLines.length}</Text>
                  </View>
                </ScrollView>
              )
            ) : (
              <ScrollView style={styles.consoleScroll} contentContainerStyle={styles.consoleContent}>
                <View style={styles.notesCard}>
                  <Text style={styles.notesTitle}>How This {activeLangSpec.name} Solution Works</Text>
                  <Text style={styles.notesBody} selectable>
                    {result.explanation || activeLangSpec.starterExplanation}
                  </Text>
                </View>
              </ScrollView>
            )}

            <View style={styles.previewFooterRow}>
              <TouchableOpacity style={styles.downloadBtn} onPress={handleDownload} activeOpacity={0.85}>
                <Text style={styles.downloadBtnIcon}>↓</Text>
                <Text style={styles.downloadBtnText}>Download .{activeLangSpec.ext}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.previewBtn}
                onPress={() => shareCodeSnippet(result.fileName, result.code)}
                activeOpacity={0.85}
              >
                <Text style={styles.previewBtnText}>Share Code</Text>
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        ) : null}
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
    gap: 12,
  },

  heroCard: {
    minHeight: 142,
    paddingVertical: 16,
    borderRadius: 20,
    backgroundColor: TOOL_THEME.violetLight,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
    justifyContent: 'center',
  },
  heroArtwork: {
    position: 'absolute',
    right: -8,
    top: 0,
    bottom: 0,
    width: '62%',
    height: '100%',
  },
  heroLeftOverlay: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '54%',
    backgroundColor: 'rgba(245, 243, 255, 0.88)',
  },
  heroContent: {
    paddingHorizontal: 16,
    maxWidth: '58%',
  },
  heroTitle: {
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  heroTitleDark: {
    color: TOOL_THEME.textPrimary,
  },
  heroTitlePurple: {
    color: TOOL_THEME.violet,
  },
  heroSubtitle: {
    marginTop: 5,
    fontSize: 12,
    lineHeight: 17,
    color: TOOL_THEME.textSecondary,
    fontWeight: '500',
  },
  heroAccentLine: {
    marginTop: 10,
    width: 80,
    height: 3.5,
    borderRadius: 99,
    backgroundColor: TOOL_THEME.violet,
    transform: [{ rotate: '-2.5deg' }],
  },

  langSelectorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: TOOL_THEME.card,
    borderRadius: 16,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  langLogoBadge: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  langLogoImg: {
    width: 30,
    height: 30,
  },
  langSelectorTextWrap: {
    flex: 1,
  },
  langSelectorLabel: {
    fontSize: 12,
    color: TOOL_THEME.textMuted,
    fontWeight: '500',
  },
  langValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 1,
  },
  langSelectorValue: {
    fontSize: 16,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
  },
  extPill: {
    backgroundColor: TOOL_THEME.violetLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  extPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: TOOL_THEME.violet,
  },
  chevronCircle: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronText: {
    fontSize: 20,
    color: TOOL_THEME.textSecondary,
    marginTop: -6,
  },

  emptyStageBox: {
    marginTop: 4,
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
    justifyContent: 'center',
    gap: 10,
    backgroundColor: TOOL_THEME.surface,
    borderRadius: 16,
    paddingVertical: 18,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
  },
  generatingCardText: {
    fontSize: 14,
    fontWeight: '700',
    color: TOOL_THEME.violetText,
  },

  outputCard: {
    backgroundColor: TOOL_THEME.card,
    borderRadius: 20,
    padding: 15,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  outputHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 8,
  },
  outputHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  codeBracketIcon: {
    fontSize: 16,
    fontWeight: '900',
    color: TOOL_THEME.violet,
  },
  outputTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
  },
  readyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  readyPillBusy: {
    backgroundColor: TOOL_THEME.violetPill,
  },
  readyCheckCircle: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#16A34A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  readyCheckBusy: {
    backgroundColor: TOOL_THEME.violet,
  },
  readyCheckMark: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
  },
  readyText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#15803D',
  },
  readyTextBusy: {
    color: TOOL_THEME.violet,
  },

  codeEditorShell: {
    backgroundColor: '#131926',
    borderRadius: 16,
    paddingTop: 10,
    paddingBottom: 14,
    paddingHorizontal: 12,
    minHeight: 150,
  },
  codeEditorTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.14)',
  },
  fileChipDark: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    maxWidth: '68%',
  },
  fileChipDarkText: {
    fontSize: 11.5,
    color: '#CBD5E1',
    fontWeight: '600',
  },
  copyPill: {
    backgroundColor: '#1F2937',
    borderWidth: 1,
    borderColor: '#374151',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  copyPillDone: {
    backgroundColor: '#065F46',
    borderColor: '#10B981',
  },
  copyPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  codeScrollHorizontal: {
    paddingRight: 16,
  },
  codeLinesColumn: {
    gap: 2,
  },
  codeLineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  lineNumberText: {
    width: 24,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12.5,
    lineHeight: 20,
    color: '#64748B',
    textAlign: 'right',
    marginRight: 12,
  },
  codeLineText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
    lineHeight: 20,
    color: '#E2E8F0',
  },
  codeTokenBase: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13,
    lineHeight: 20,
  },
  tokenKeyword: {
    fontWeight: '700',
  },

  outputStrip: {
    marginTop: 10,
    borderRadius: 12,
    backgroundColor: TOOL_THEME.surface,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  outputStripLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: TOOL_THEME.violet,
    letterSpacing: 0.9,
    marginBottom: 2,
  },
  outputStripText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    color: TOOL_THEME.textPrimary,
    lineHeight: 17,
  },
  downloadBanner: {
    marginTop: 8,
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  downloadBannerText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#047857',
  },

  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  downloadBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: TOOL_THEME.violetLight,
    borderWidth: 1.5,
    borderColor: TOOL_THEME.violetBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  downloadBtnIcon: {
    fontSize: 16,
    fontWeight: '900',
    color: TOOL_THEME.violet,
  },
  downloadBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: TOOL_THEME.violet,
  },
  previewBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: TOOL_THEME.violet,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    shadowColor: TOOL_THEME.violet,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 4,
  },
  previewBtnIcon: {
    fontSize: 15,
    color: '#FFFFFF',
  },
  previewBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    maxHeight: '78%',
  },
  sheetHandle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
    marginBottom: 10,
  },
  sheetClose: {
    fontSize: 14,
    fontWeight: '700',
    color: TOOL_THEME.violet,
  },
  langListScroll: {
    maxHeight: 460,
  },
  sheetIdeasList: {
    gap: 8,
  },
  ideaOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: TOOL_THEME.textPrimary,
  },
  langOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
  },
  langOptionRowActive: {
    backgroundColor: TOOL_THEME.violetLight,
    borderColor: '#C4B5FD',
  },
  langOptionLogoBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  langOptionLogoImg: {
    width: 28,
    height: 28,
  },
  langOptionMeta: {
    flex: 1,
  },
  langOptionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  langOptionName: {
    fontSize: 15,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
  },
  langOptionExtPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 5,
  },
  langOptionExtText: {
    fontSize: 11,
    fontWeight: '700',
    color: TOOL_THEME.textSecondary,
  },
  langOptionTagline: {
    marginTop: 2,
    fontSize: 12,
    color: TOOL_THEME.textMuted,
  },
  langOptionCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: TOOL_THEME.violet,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langOptionCheckText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },

  previewScreen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: TOOL_THEME.border,
  },
  previewTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  previewLogoSmall: {
    width: 30,
    height: 30,
  },
  previewHeaderTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
  },
  previewHeaderSub: {
    fontSize: 12,
    color: TOOL_THEME.textMuted,
    fontWeight: '600',
  },
  previewCloseBtn: {
    backgroundColor: TOOL_THEME.violetLight,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
  },
  previewCloseText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: TOOL_THEME.violet,
  },
  previewTabsRow: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
  },
  previewTabBtn: {
    flex: 1,
    height: 38,
    borderRadius: 12,
    backgroundColor: TOOL_THEME.surface,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewTabActive: {
    backgroundColor: TOOL_THEME.violet,
    borderColor: TOOL_THEME.violet,
  },
  previewTabText: {
    fontSize: 13,
    fontWeight: '700',
    color: TOOL_THEME.textSecondary,
  },
  previewTabTextActive: {
    color: '#FFFFFF',
  },
  webViewWrap: {
    flex: 1,
    marginHorizontal: 12,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
    backgroundColor: '#FFFFFF',
  },
  consoleScroll: {
    flex: 1,
  },
  consoleContent: {
    padding: 14,
    gap: 12,
  },
  consoleCard: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
    padding: 14,
  },
  consoleCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  consoleDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  consoleDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  consoleHeading: {
    marginLeft: 6,
    fontSize: 11,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.8,
  },
  consoleCopyText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#C4B5FD',
  },
  consoleStdout: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 13.5,
    lineHeight: 21,
    color: '#6EE7B7',
  },
  sourceSummaryCard: {
    backgroundColor: TOOL_THEME.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    gap: 4,
  },
  sourceSummaryTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
    marginBottom: 2,
  },
  sourceSummaryLine: {
    fontSize: 13,
    color: TOOL_THEME.textSecondary,
    fontWeight: '500',
  },
  notesCard: {
    backgroundColor: TOOL_THEME.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
  },
  notesTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
    marginBottom: 8,
  },
  notesBody: {
    fontSize: 14,
    lineHeight: 22,
    color: TOOL_THEME.textSecondary,
  },
  previewFooterRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: TOOL_THEME.border,
  },
});
