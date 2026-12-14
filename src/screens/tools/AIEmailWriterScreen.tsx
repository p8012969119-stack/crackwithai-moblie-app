import React, { useEffect, useRef, useState } from 'react';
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
import { aiApi } from '../../api/aiApi';
import { useSpeechToText } from '../../hooks/useSpeechToText';
import { copyToClipboard } from '../../utils/clipboard';
import { downloadCodeFile } from '../../utils/codeFileExport';
import {
  ICON_CLEAR,
  ICON_COPY,
  ICON_DOWNLOAD,
  ICON_SPARKLES,
  ICON_TOOL_EMAIL,
  ICON_WAND,
  TOOL_THEME,
  ToolBottomInputBar,
  ToolTopBar,
} from './AiToolChrome';

const TONES = ['Professional', 'Friendly', 'Urgent'] as const;

const EMAIL_TEMPLATES = [
  'Follow up after a job interview and thank the hiring team',
  'Request a 15-minute project sync meeting next week',
  'Send a concise weekly progress update to my manager',
  'Politely decline an invitation while keeping the door open',
];

export const AIEmailWriterScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const scrollViewRef = useRef<ScrollView>(null);

  const [prompt, setPrompt] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [ccEmail, setCcEmail] = useState('');
  const [bccEmail, setBccEmail] = useState('');
  const [subjectHint, setSubjectHint] = useState('');
  const [linkText, setLinkText] = useState('');
  const [selectedTone, setSelectedTone] = useState<string>('Professional');
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [composerCollapsed, setComposerCollapsed] = useState(false);
  const [toneModalOpen, setToneModalOpen] = useState(false);
  const [ideasModalOpen, setIdeasModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generatedEmail, setGeneratedEmail] = useState<{
    subject: string;
    body: string;
  } | null>(null);

  const { isListening, toggleListening, stopListening } = useSpeechToText({
    getCurrentText: () => prompt,
    onTextReceived: (text) => setPrompt(text.slice(0, 1000)),
  });

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 2200);
  };

  const handleGoBack = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('MainTabs', { screen: 'ToolsTab' });
    }
  };

  useEffect(() => {
    const onBackPress = () => {
      handleGoBack();
      return true;
    };
    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, [navigation]);

  useEffect(() => {
    if (generatedEmail) {
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 150);
    }
  }, [generatedEmail]);

  const handleGenerateEmail = async () => {
    const cleanBody = prompt.trim();
    const cleanSubject = subjectHint.trim();
    const cleanTo = recipientEmail.trim();
    const cleanLink = linkText.trim();
    const cleanPrompt = [
      cleanBody,
      cleanSubject ? `Subject focus: ${cleanSubject}` : '',
      cleanLink ? `Key details/CTA: ${cleanLink}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    if (!cleanPrompt) {
      Alert.alert('Input Required', 'Please fill in Body or Subject details for the email you want to write.');
      return;
    }

    setGenerating(true);
    setGeneratedEmail(null);

    try {
      const res = await aiApi.generateEmail(
        {
          to: cleanTo,
          subject: cleanSubject,
          cc: ccEmail.trim(),
          bcc: bccEmail.trim(),
          linkText: cleanLink,
          reason: cleanPrompt,
          prompt: cleanPrompt,
          body: cleanPrompt,
        },
        selectedTone
      );

      if (res.success && res.data && res.data.body) {
        setGeneratedEmail({
          subject: res.data.subject || cleanSubject || 'Email Update',
          body: res.data.body.replace(/CrackWithAI Team/gi, '[Your Name]'),
        });
        setComposerCollapsed(true);
      } else {
        setGeneratedEmail({
          subject: cleanSubject || `Regarding: ${(cleanBody || cleanPrompt).slice(0, 35)}`,
          body: `Dear Recipient,\n\nI am writing to communicate regarding: ${cleanPrompt}.\n\nPlease let me know if you need any additional details.\n\nBest regards,\n[Your Name]`,
        });
        setComposerCollapsed(true);
      }
    } catch (err: any) {
      console.warn('[AIEmailWriterScreen] Error generating email:', err?.message || err);
      setGeneratedEmail({
        subject: cleanSubject || `Regarding: ${(cleanBody || cleanPrompt).slice(0, 35)}`,
        body: `Dear Recipient,\n\nI am writing to follow up regarding: ${cleanPrompt}.\n\nPlease let me know if any further details are required.\n\nBest regards,\n[Your Name]`,
      });
      setComposerCollapsed(true);
    } finally {
      setGenerating(false);
    }
  };

  const handleResetAll = () => {
    stopListening();
    setPrompt('');
    setRecipientEmail('');
    setCcEmail('');
    setBccEmail('');
    setSubjectHint('');
    setLinkText('');
    setGeneratedEmail(null);
    setComposerCollapsed(false);
    setToastMessage(null);
  };

  const handleDownloadText = async () => {
    if (!generatedEmail) return;
    try {
      const content = `Subject: ${generatedEmail.subject}\n\n${generatedEmail.body}`;
      const saved = await downloadCodeFile({
        code: content,
        fileName: `generated_email_${Date.now()}.txt`,
        mimeType: 'text/plain',
        fallbackExt: 'txt',
      });
      if (saved.savedToDevice) {
        showToast(`Saved to ${saved.locationLabel}`);
      } else {
        showToast('Email prepared for sharing');
      }
    } catch (err: any) {
      Alert.alert('Download Failed', err?.message || 'Unable to export email file.');
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />

      <ToolTopBar
        title="AI Email Writer"
        backLabel="← AI Tools"
        onBack={handleGoBack}
        onReset={handleResetAll}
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
          {/* PROFESSIONAL WHITE EDITORIAL HEADER */}
          <View style={styles.heroHeader}>
            <Text style={styles.eyebrow}>AI EMAIL WRITER</Text>
            <Text style={styles.mainHeadline}>Write a clean email from simple details</Text>
            <Text style={styles.subHeadline}>
              Fill the composer, generate once, then the inputs collapse so the finished email stays clear.
            </Text>
          </View>

          {Boolean(toastMessage) && (
            <View style={styles.toastBanner}>
              <Text style={styles.toastBannerText}>{toastMessage}</Text>
            </View>
          )}

          {/* COLLAPSED INPUTS SUMMARY BANNER */}
          {generatedEmail && composerCollapsed && (
            <View style={styles.collapsedBanner}>
              <View style={styles.collapsedInfo}>
                <Text style={styles.collapsedLabel}>INPUTS SAVED</Text>
                <Text style={styles.collapsedMeta} numberOfLines={2}>
                  {selectedTone}
                  {recipientEmail.trim() ? ` • ${recipientEmail.trim()}` : ''}
                  {subjectHint.trim() ? ` • ${subjectHint.trim()}` : ''}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.editInputsBtn}
                onPress={() => setComposerCollapsed(false)}
                activeOpacity={0.85}
              >
                <Text style={styles.editInputsBtnText}>Edit inputs</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* COMPOSER FORM */}
          {(!generatedEmail || !composerCollapsed) && (
            <View style={styles.composerCard}>
              {/* TONE CHIPS */}
              <View style={styles.toneSection}>
                <Text style={styles.toneSectionLabel}>Tone</Text>
                <View style={styles.toneRow}>
                  {TONES.map((tone) => {
                    const active = selectedTone === tone;
                    return (
                      <TouchableOpacity
                        key={tone}
                        style={[styles.toneChip, active && styles.toneChipActive]}
                        onPress={() => setSelectedTone(tone)}
                        activeOpacity={0.84}
                      >
                        <Text style={[styles.toneChipText, active && styles.toneChipTextActive]}>
                          {tone}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* TO */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>To</Text>
                <TextInput
                  style={[styles.inputBox, focusedField === 'to' && styles.inputBoxFocused]}
                  placeholder="jane@company.com"
                  placeholderTextColor={TOOL_THEME.placeholder}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={recipientEmail}
                  onChangeText={setRecipientEmail}
                  onFocus={() => setFocusedField('to')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              {/* CC / BCC */}
              <View style={styles.twoColRow}>
                <View style={[styles.fieldGroup, styles.flex]}>
                  <Text style={styles.fieldLabelSmall}>Cc</Text>
                  <TextInput
                    style={[styles.inputBox, focusedField === 'cc' && styles.inputBoxFocused]}
                    placeholder="optional@company.com"
                    placeholderTextColor={TOOL_THEME.placeholder}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={ccEmail}
                    onChangeText={setCcEmail}
                    onFocus={() => setFocusedField('cc')}
                    onBlur={() => setFocusedField(null)}
                  />
                </View>
                <View style={[styles.fieldGroup, styles.flex]}>
                  <Text style={styles.fieldLabelSmall}>Bcc</Text>
                  <TextInput
                    style={[styles.inputBox, focusedField === 'bcc' && styles.inputBoxFocused]}
                    placeholder="private@company.com"
                    placeholderTextColor={TOOL_THEME.placeholder}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={bccEmail}
                    onChangeText={setBccEmail}
                    onFocus={() => setFocusedField('bcc')}
                    onBlur={() => setFocusedField(null)}
                  />
                </View>
              </View>

              {/* SUBJECT */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Subject</Text>
                <TextInput
                  style={[styles.inputBox, focusedField === 'subject' && styles.inputBoxFocused]}
                  placeholder="Quick idea for improving conversions"
                  placeholderTextColor={TOOL_THEME.placeholder}
                  value={subjectHint}
                  onChangeText={setSubjectHint}
                  onFocus={() => setFocusedField('subject')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              {/* BODY */}
              <View style={styles.fieldGroup}>
                <View style={styles.bodyHeaderRow}>
                  <Text style={styles.fieldLabel}>Body</Text>
                  {prompt.trim().length > 0 && (
                    <TouchableOpacity onPress={() => setPrompt('')} activeOpacity={0.7}>
                      <Text style={styles.clearLink}>Clear</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <TextInput
                  style={[
                    styles.inputBox,
                    styles.textAreaBox,
                    focusedField === 'body' && styles.inputBoxFocused,
                  ]}
                  multiline
                  textAlignVertical="top"
                  placeholder="What should this email accomplish?"
                  placeholderTextColor={TOOL_THEME.placeholder}
                  value={prompt}
                  onChangeText={setPrompt}
                  onFocus={() => setFocusedField('body')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              {/* LINK TEXT */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Link text</Text>
                <TextInput
                  style={[styles.inputBox, focusedField === 'link' && styles.inputBoxFocused]}
                  placeholder="Optional CTA, link, deadline, or small detail to include."
                  placeholderTextColor={TOOL_THEME.placeholder}
                  value={linkText}
                  onChangeText={setLinkText}
                  onFocus={() => setFocusedField('link')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              {/* VIOLET ROUNDED PRIMARY CTA BUTTON */}
              <TouchableOpacity
                style={[styles.generateButton, generating && styles.generateButtonDisabled]}
                onPress={handleGenerateEmail}
                disabled={generating}
                activeOpacity={0.88}
              >
                {generating ? (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.generateButtonText}>Writing your email...</Text>
                  </View>
                ) : (
                  <View style={styles.loadingRow}>
                    <Image source={ICON_WAND} style={styles.generateBtnIcon} resizeMode="contain" />
                    <Text style={styles.generateButtonText}>Generate my email</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          )}

          {/* LOADING SHIMMER PANEL */}
          {generating && (
            <View style={styles.generatedPanel}>
              <Text style={styles.writingTitle}>Writing your email...</Text>
              <View style={styles.skeletonBarShort} />
              <View style={styles.skeletonBoxLarge} />
            </View>
          )}

          {/* FINISHED EMAIL PANEL */}
          {!generating && generatedEmail && (
            <View style={styles.generatedPanel}>
              <View style={styles.panelHeaderRow}>
                <View>
                  <Text style={styles.panelEyebrow}>FINISHED EMAIL</Text>
                  <Text style={styles.panelTitle}>Ready to send</Text>
                </View>
                <TouchableOpacity
                  style={styles.regeneratePill}
                  onPress={handleGenerateEmail}
                  activeOpacity={0.82}
                >
                  <Text style={styles.regeneratePillText}>Regenerate</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.subjectCard}>
                <Text style={styles.subjectEyebrow}>SUBJECT</Text>
                <Text style={styles.subjectValue} selectable>
                  {generatedEmail.subject}
                </Text>
              </View>

              <View style={styles.emailPreviewBox}>
                <Text style={styles.emailPreviewText} selectable>
                  {generatedEmail.body}
                </Text>
              </View>

              <View style={styles.actionPillsRow}>
                <TouchableOpacity
                  style={styles.violetActionBtn}
                  onPress={() => {
                    const full = `Subject: ${generatedEmail.subject}\n\n${generatedEmail.body}`;
                    copyToClipboard(full, 'Email');
                    showToast('Email copied');
                  }}
                  activeOpacity={0.85}
                >
                  <Image source={ICON_COPY} style={styles.btnIconWhite} resizeMode="contain" />
                  <Text style={styles.violetActionBtnText}>Copy</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.violetOutlineBtn}
                  onPress={() => {
                    copyToClipboard(generatedEmail.subject, 'Subject');
                    showToast('Subject copied');
                  }}
                  activeOpacity={0.84}
                >
                  <Image source={ICON_COPY} style={styles.btnIconViolet} resizeMode="contain" />
                  <Text style={styles.violetOutlineBtnText}>Copy Subject</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.violetOutlineBtn}
                  onPress={handleDownloadText}
                  activeOpacity={0.84}
                >
                  <Image source={ICON_DOWNLOAD} style={styles.btnIconViolet} resizeMode="contain" />
                  <Text style={styles.violetOutlineBtnText}>Download</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.neutralOutlineBtn}
                  onPress={() => {
                    setGeneratedEmail(null);
                    setComposerCollapsed(false);
                  }}
                  activeOpacity={0.84}
                >
                  <Image source={ICON_CLEAR} style={styles.btnIconMuted} resizeMode="contain" />
                  <Text style={styles.neutralOutlineBtnText}>Clear</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </ScrollView>

        {/* UNIFIED BOTTOM FLOATING WHITE/VIOLET INPUT BAR WITH EMAIL ICON & MIC */}
        <ToolBottomInputBar
          value={prompt}
          onChangeText={setPrompt}
          placeholder="Describe or speak your email..."
          isListening={isListening}
          onToggleListening={toggleListening}
          onSubmit={handleGenerateEmail}
          loading={generating}
          toolIcon={ICON_TOOL_EMAIL}
          modeLabel={selectedTone}
          onPressMode={() => setToneModalOpen(true)}
          ideasLabel="Templates"
          onPressPlus={() => setIdeasModalOpen(true)}
          maxLength={1000}
          bottomInset={insets.bottom}
        />
      </KeyboardAvoidingView>

      {/* TONE PICKER MODAL */}
      <Modal
        visible={toneModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setToneModalOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setToneModalOpen(false)}>
          <Pressable style={[styles.sheetCard, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Select Email Tone</Text>
            {TONES.map((tone) => {
              const active = selectedTone === tone;
              return (
                <TouchableOpacity
                  key={tone}
                  style={[styles.sheetOptionRow, active && styles.sheetOptionRowActive]}
                  onPress={() => {
                    setSelectedTone(tone);
                    setToneModalOpen(false);
                  }}
                >
                  <Image source={ICON_TOOL_EMAIL} style={styles.sheetOptionIcon} resizeMode="contain" />
                  <View style={styles.flex}>
                    <Text style={styles.sheetOptionName}>{tone}</Text>
                    <Text style={styles.sheetOptionDesc}>
                      {tone === 'Professional'
                        ? 'Polished, clear & business-ready'
                        : tone === 'Friendly'
                          ? 'Warm, approachable & conversational'
                          : 'Direct, concise & action-oriented'}
                    </Text>
                  </View>
                  {active && <Text style={styles.sheetCheck}>✓</Text>}
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>

      {/* QUICK EMAIL TEMPLATES MODAL */}
      <Modal
        visible={ideasModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIdeasModalOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setIdeasModalOpen(false)}>
          <Pressable style={[styles.sheetCard, { paddingBottom: insets.bottom + 18 }]} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Email Prompt Templates</Text>
            {EMAIL_TEMPLATES.map((tpl) => (
              <TouchableOpacity
                key={tpl}
                style={styles.sheetOptionRow}
                onPress={() => {
                  setPrompt(tpl);
                  setIdeasModalOpen(false);
                }}
              >
                <Image source={ICON_SPARKLES} style={styles.sheetOptionIcon} resizeMode="contain" />
                <Text style={styles.ideaPromptText}>{tpl}</Text>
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
  container: {
    flex: 1,
    backgroundColor: TOOL_THEME.bg,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 24,
    gap: 16,
  },

  heroHeader: {
    gap: 6,
  },
  eyebrow: {
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 2.8,
    color: TOOL_THEME.violet,
  },
  mainHeadline: {
    fontSize: 25,
    fontWeight: '900',
    lineHeight: 32,
    color: TOOL_THEME.textPrimary,
  },
  subHeadline: {
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 20,
    color: TOOL_THEME.textMuted,
  },

  toastBanner: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
    backgroundColor: TOOL_THEME.violetLight,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  toastBannerText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: TOOL_THEME.violetText,
  },

  collapsedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
    backgroundColor: TOOL_THEME.violetLight,
    padding: 15,
  },
  collapsedInfo: {
    flex: 1,
  },
  collapsedLabel: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.8,
    color: TOOL_THEME.violet,
  },
  collapsedMeta: {
    marginTop: 4,
    fontSize: 13.5,
    fontWeight: '700',
    color: TOOL_THEME.textSecondary,
  },
  editInputsBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
  },
  editInputsBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: TOOL_THEME.violet,
  },

  composerCard: {
    borderRadius: 20,
    padding: 16,
    backgroundColor: TOOL_THEME.card,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    gap: 16,
  },

  toneSection: {
    gap: 8,
  },
  toneSectionLabel: {
    fontSize: 14.5,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
  },
  toneRow: {
    flexDirection: 'row',
    gap: 8,
  },
  toneChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: TOOL_THEME.surface,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    alignItems: 'center',
  },
  toneChipActive: {
    backgroundColor: TOOL_THEME.violet,
    borderColor: TOOL_THEME.violet,
  },
  toneChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: TOOL_THEME.textSecondary,
  },
  toneChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },

  fieldGroup: {
    gap: 6,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  fieldLabel: {
    fontSize: 15,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
  },
  fieldLabelSmall: {
    fontSize: 14,
    fontWeight: '700',
    color: TOOL_THEME.textPrimary,
  },
  inputBox: {
    borderWidth: 1.5,
    borderColor: TOOL_THEME.border,
    backgroundColor: TOOL_THEME.surface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: TOOL_THEME.textPrimary,
  },
  inputBoxFocused: {
    borderColor: TOOL_THEME.violet,
    backgroundColor: '#FFFFFF',
  },
  textAreaBox: {
    minHeight: 118,
    lineHeight: 22,
  },
  bodyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  clearLink: {
    fontSize: 12.5,
    fontWeight: '700',
    color: TOOL_THEME.violet,
  },

  generateButton: {
    height: 52,
    backgroundColor: TOOL_THEME.violet,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    shadowColor: TOOL_THEME.violet,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.24,
    shadowRadius: 10,
    elevation: 4,
  },
  generateButtonDisabled: {
    opacity: 0.65,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  generateButtonText: {
    fontSize: 16.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  generateBtnIcon: {
    width: 18,
    height: 18,
    tintColor: '#FFFFFF',
  },

  generatedPanel: {
    borderRadius: 20,
    backgroundColor: TOOL_THEME.card,
    padding: 16,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
    gap: 14,
  },
  writingTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
  },
  skeletonBarShort: {
    height: 20,
    borderRadius: 10,
    backgroundColor: TOOL_THEME.violetPill,
  },
  skeletonBoxLarge: {
    height: 150,
    borderRadius: 16,
    backgroundColor: TOOL_THEME.violetLight,
  },
  panelHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  panelEyebrow: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 2.2,
    color: TOOL_THEME.violet,
  },
  panelTitle: {
    marginTop: 2,
    fontSize: 20,
    fontWeight: '900',
    color: TOOL_THEME.textPrimary,
  },
  regeneratePill: {
    backgroundColor: TOOL_THEME.violetLight,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  regeneratePillText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: TOOL_THEME.violet,
  },
  subjectCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
    backgroundColor: TOOL_THEME.violetLight,
    padding: 14,
  },
  subjectEyebrow: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.5,
    color: TOOL_THEME.violet,
  },
  subjectValue: {
    marginTop: 5,
    fontSize: 16,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
  },
  emailPreviewBox: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    backgroundColor: TOOL_THEME.surface,
    padding: 15,
    minHeight: 180,
  },
  emailPreviewText: {
    fontSize: 14.5,
    fontWeight: '500',
    lineHeight: 24,
    color: TOOL_THEME.textPrimary,
  },
  actionPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  violetActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: TOOL_THEME.violet,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 11,
    shadowColor: TOOL_THEME.violet,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 2,
  },
  violetActionBtnText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  violetOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: TOOL_THEME.violetLight,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  violetOutlineBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: TOOL_THEME.violet,
  },
  neutralOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: TOOL_THEME.surface,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  neutralOutlineBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: TOOL_THEME.textSecondary,
  },
  btnIconWhite: {
    width: 15,
    height: 15,
    tintColor: '#FFFFFF',
  },
  btnIconViolet: {
    width: 15,
    height: 15,
    tintColor: TOOL_THEME.violet,
  },
  btnIconMuted: {
    width: 13,
    height: 13,
    tintColor: TOOL_THEME.textSecondary,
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
    width: 18,
    height: 18,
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
  ideaPromptText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: TOOL_THEME.textPrimary,
    lineHeight: 19,
  },
});
