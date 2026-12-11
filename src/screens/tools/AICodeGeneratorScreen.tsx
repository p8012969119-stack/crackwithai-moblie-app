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
  TextInput,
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
  isStarter: boolean;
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
      if (languageModalVisible) {
        setLanguageModalVisible(false);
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
  }, [languageModalVisible, previewModalVisible]);

  const activeLangSpec = useMemo(
    () => getCodeLanguageSpec(result?.language || selectedLang.name),
    [result?.language, selectedLang.name],
  );

  const codeLines = useMemo(() => (result?.code ? String(result.code).split(/\r?\n/) : []), [result?.code]);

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
      Alert.alert('Describe Your Code', 'Please type what you want AI to build (e.g. "Create a simple calculator").');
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
          isStarter: false,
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

  const handleOpenPreview = () => {
    setPreviewTab('preview');
    setLiveJsOutput(null);
    setPreviewModalVisible(true);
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
      <StatusBar barStyle="dark-content" backgroundColor="#F6F4FB" />

      {/* Minimal Header */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.topIconBtn} onPress={handleGoBack} activeOpacity={0.75}>
          <Text style={styles.topBackArrow}>←</Text>
        </TouchableOpacity>
        <Text style={styles.topBarBrand}>CrackWithAI Studio</Text>
        <TouchableOpacity style={styles.topResetBtn} onPress={handleReset} activeOpacity={0.75}>
          <Text style={styles.topResetText}>Reset</Text>
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollViewRef}
          style={styles.flex}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 24 }]}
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
                Describe what you need,{'\n'}and let AI write the code for you!
              </Text>
              <View style={styles.heroAccentLine} />
            </View>
          </View>

          {/* LANGUAGE SELECTOR DROPDOWN */}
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

          {/* DESCRIBE YOUR CODE CARD */}
          <View style={styles.promptCard}>
            <View style={styles.promptHeaderRow}>
              <View style={styles.promptHeaderLeft}>
                <View style={styles.pencilBadge}>
                  <Text style={styles.pencilGlyph}>✎</Text>
                </View>
                <Text style={styles.promptTitle}>Describe Your Code</Text>
              </View>
              <TouchableOpacity
                style={[styles.voicePill, isListening && styles.voicePillActive]}
                onPress={toggleListening}
                activeOpacity={0.8}
              >
                <Text style={[styles.voicePillText, isListening && styles.voicePillTextActive]}>
                  {isListening ? '● Listening' : 'Voice'}
                </Text>
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.promptInput}
              multiline
              maxLength={MAX_PROMPT_LENGTH}
              placeholder={'e.g. Create a simple calculator\nor Generate a login form'}
              placeholderTextColor="#94A3B8"
              value={prompt}
              onChangeText={setPrompt}
              textAlignVertical="top"
            />

            <View style={styles.promptFooterRow}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.ideaChipsRow}
              >
                {QUICK_IDEAS.map((idea) => (
                  <TouchableOpacity
                    key={idea}
                    style={styles.ideaChip}
                    onPress={() => setPrompt(idea)}
                    activeOpacity={0.75}
                  >
                    <Text style={styles.ideaChipText}>{idea}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={styles.charCount}>
                {prompt.length}/{MAX_PROMPT_LENGTH}
              </Text>
            </View>
          </View>

          {/* PRIMARY CTA BUTTON */}
          <TouchableOpacity
            style={[styles.generateBtnOuter, generating && styles.generateBtnDisabled]}
            onPress={handleGenerateCode}
            disabled={generating}
            activeOpacity={0.88}
          >
            <View style={styles.generateBtnHighlight} />
            {generating ? (
              <View style={styles.generateBtnRow}>
                <ActivityIndicator size="small" color="#FFFFFF" />
                <Text style={styles.generateBtnText}>Generating {selectedLang.name} Code...</Text>
              </View>
            ) : (
              <View style={styles.generateBtnRow}>
                <Text style={styles.sparkleGlyph}>✦</Text>
                <Text style={styles.generateBtnText}>Generate Code</Text>
                <Text style={styles.arrowGlyph}>→</Text>
              </View>
            )}
          </TouchableOpacity>

          {/* GENERATED CODE CARD (shown only after Generate Code is clicked) */}
          {generating && !result && (
            <View style={styles.generatingCard}>
              <ActivityIndicator size="small" color="#6D28D9" />
              <Text style={styles.generatingCardText}>
                Writing clean {selectedLang.name} code...
              </Text>
            </View>
          )}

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

            {/* DARK SYNTAX-HIGHLIGHTED IDE VIEWER */}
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

            {/* INLINE OUTPUT PREVIEW STRIP */}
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

            {/* DOWNLOAD & PREVIEW ACTION ROW */}
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={styles.downloadBtn}
                onPress={handleDownload}
                disabled={downloading}
                activeOpacity={0.85}
              >
                {downloading ? (
                  <ActivityIndicator size="small" color="#6D28D9" />
                ) : (
                  <>
                    <Text style={styles.downloadBtnIcon}>↓</Text>
                    <Text style={styles.downloadBtnText}>Download</Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.previewBtn}
                onPress={handleOpenPreview}
                activeOpacity={0.88}
              >
                <Text style={styles.previewBtnIcon}>◉</Text>
                <Text style={styles.previewBtnText}>Preview</Text>
              </TouchableOpacity>
            </View>
          </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* LANGUAGE PICKER BOTTOM SHEET MODAL */}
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
          <Pressable style={[styles.sheetContainer, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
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

      {/* INTERACTIVE OUTPUT & LIVE PREVIEW MODAL */}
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
                        } catch {
                          // ignore parse errors
                        }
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
    backgroundColor: '#F6F4FB',
  },
  topBar: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  topIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E8E3F5',
  },
  topBackArrow: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1E1B4B',
  },
  topBarBrand: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E1B4B',
  },
  topResetBtn: {
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 11,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topResetText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#6D28D9',
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 4,
    gap: 12,
  },

  // HERO BANNER CARD
  heroCard: {
    minHeight: 146,
    paddingVertical: 16,
    borderRadius: 22,
    backgroundColor: '#ECE4FF',
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: '#DDD2FA',
    shadowColor: '#6D28D9',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 14,
    elevation: 4,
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
    backgroundColor: 'rgba(241, 235, 255, 0.85)',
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
    color: '#111827',
  },
  heroTitlePurple: {
    color: '#6D28D9',
  },
  heroSubtitle: {
    marginTop: 5,
    fontSize: 12,
    lineHeight: 17,
    color: '#4B5563',
    fontWeight: '500',
  },
  heroAccentLine: {
    marginTop: 10,
    width: 84,
    height: 3.5,
    borderRadius: 99,
    backgroundColor: '#7C3AED',
    transform: [{ rotate: '-2.5deg' }],
  },
  generatingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 18,
    borderWidth: 1,
    borderColor: '#E7E1F6',
  },
  generatingCardText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#5B21B6',
  },

  // LANGUAGE SELECTOR
  langSelectorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#E7E1F6',
    shadowColor: '#1E1B4B',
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
    color: '#64748B',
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
    color: '#0F172A',
  },
  extPill: {
    backgroundColor: '#F3EEFF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  extPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6D28D9',
  },
  chevronCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronText: {
    fontSize: 20,
    color: '#475569',
    marginTop: -6,
  },

  // DESCRIBE PROMPT CARD
  promptCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E7E1F6',
    shadowColor: '#1E1B4B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  promptHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  promptHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pencilBadge: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#F3EEFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pencilGlyph: {
    fontSize: 14,
    fontWeight: '800',
    color: '#6D28D9',
  },
  promptTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111827',
  },
  voicePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  voicePillActive: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
  },
  voicePillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#6D28D9',
  },
  voicePillTextActive: {
    color: '#DC2626',
  },
  promptInput: {
    minHeight: 72,
    maxHeight: 140,
    fontSize: 15,
    lineHeight: 22,
    color: '#0F172A',
    padding: 0,
  },
  promptFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    gap: 8,
  },
  ideaChipsRow: {
    gap: 6,
    paddingRight: 8,
  },
  ideaChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  ideaChipText: {
    fontSize: 11.5,
    color: '#475569',
    fontWeight: '600',
  },
  charCount: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '600',
  },

  // GENERATE BUTTON
  generateBtnOuter: {
    height: 52,
    borderRadius: 18,
    backgroundColor: '#6D28D9',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#5B21B6',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 6,
  },
  generateBtnHighlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '46%',
    backgroundColor: 'rgba(139, 92, 246, 0.38)',
  },
  generateBtnDisabled: {
    opacity: 0.72,
  },
  generateBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sparkleGlyph: {
    fontSize: 16,
    color: '#FFFFFF',
  },
  generateBtnText: {
    fontSize: 16.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  arrowGlyph: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // GENERATED CODE CARD
  outputCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 15,
    borderWidth: 1,
    borderColor: '#E7E1F6',
    shadowColor: '#1E1B4B',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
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
    color: '#6D28D9',
  },
  outputTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111827',
  },
  fileChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    maxWidth: 110,
  },
  fileChipText: {
    fontSize: 11,
    color: '#475569',
    fontWeight: '600',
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
    backgroundColor: '#EDE9FE',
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
    backgroundColor: '#7C3AED',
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
    color: '#6D28D9',
  },

  // DARK CODE VIEWER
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
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  outputStripLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6D28D9',
    letterSpacing: 0.9,
    marginBottom: 2,
  },
  outputStripText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    color: '#0F172A',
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

  // BOTTOM ACTIONS
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  downloadBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#DDD6FE',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  downloadBtnIcon: {
    fontSize: 16,
    fontWeight: '900',
    color: '#6D28D9',
  },
  downloadBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#6D28D9',
  },
  previewBtn: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    backgroundColor: '#5B21B6',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    shadowColor: '#5B21B6',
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

  // LANGUAGE PICKER SHEET
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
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
    color: '#0F172A',
  },
  sheetClose: {
    fontSize: 14,
    fontWeight: '700',
    color: '#6D28D9',
  },
  langListScroll: {
    maxHeight: 460,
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
    backgroundColor: '#F5F3FF',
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
    color: '#0F172A',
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
    color: '#475569',
  },
  langOptionTagline: {
    marginTop: 2,
    fontSize: 12,
    color: '#64748B',
  },
  langOptionCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#6D28D9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  langOptionCheckText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },

  // PREVIEW MODAL
  previewScreen: {
    flex: 1,
    backgroundColor: '#F8F7FC',
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E8E3F5',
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
    color: '#0F172A',
  },
  previewHeaderSub: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  previewCloseBtn: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
  },
  previewCloseText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#6D28D9',
  },
  previewTabsRow: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
  },
  previewTabBtn: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewTabActive: {
    backgroundColor: '#6D28D9',
    borderColor: '#6D28D9',
  },
  previewTabText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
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
    borderColor: '#DDD6FE',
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
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  sourceSummaryTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 2,
  },
  sourceSummaryLine: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '500',
  },
  notesCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  notesTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
  },
  notesBody: {
    fontSize: 14,
    lineHeight: 22,
    color: '#334155',
  },
  previewFooterRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E8E3F5',
  },
});
