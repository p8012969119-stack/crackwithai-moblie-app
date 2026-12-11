import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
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
import { copyToClipboard } from '../../utils/clipboard';
import { downloadCodeFile } from '../../utils/codeFileExport';
import { TOOL_THEME, ToolTopBar } from './AiToolChrome';

const TONES = ['Professional', 'Friendly', 'Urgent'] as const;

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
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generatedEmail, setGeneratedEmail] = useState<{
    subject: string;
    body: string;
  } | null>(null);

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
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 28 }]}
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
                  <Text style={styles.generateButtonText}>Generate my email</Text>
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
                  <Text style={styles.violetOutlineBtnText}>Copy Subject</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.violetOutlineBtn}
                  onPress={handleDownloadText}
                  activeOpacity={0.84}
                >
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
                  <Text style={styles.neutralOutlineBtnText}>Clear</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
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
    backgroundColor: TOOL_THEME.violet,
    borderRadius: 14,
    paddingHorizontal: 18,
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
    backgroundColor: TOOL_THEME.violetLight,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  violetOutlineBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: TOOL_THEME.violet,
  },
  neutralOutlineBtn: {
    backgroundColor: TOOL_THEME.surface,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  neutralOutlineBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: TOOL_THEME.textSecondary,
  },
});
