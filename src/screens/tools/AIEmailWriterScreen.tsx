import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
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
import { useSpeechToText } from '../../hooks/useSpeechToText';
import { copyToClipboard } from '../../utils/clipboard';
import { downloadCodeFile } from '../../utils/codeFileExport';

const ICON_MIC = require('../../assets/glass-icons/mic.png');

const TONES = ['Professional', 'Friendly', 'Urgent'] as const;

export const AIEmailWriterScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const scrollViewRef = useRef<ScrollView>(null);

  // Core logic states preserved + composer fields matching Web application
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

  // Real Speech-To-Text hook: listens to user voice and types into Body input in real time
  const { isListening, toggleListening, stopListening } = useSpeechToText({
    getCurrentText: () => prompt,
    onTextReceived: (text) => setPrompt(text),
  });

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 2200);
  };

  const handleGoBack = () => {
    stopListening();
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
    stopListening();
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
      Alert.alert('Input Required', 'Please fill in Body or Subject details (or tap Voice Input).');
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

      {/* WEB-STYLE TOP NAVIGATION BAR */}
      <View style={styles.topRow}>
        <TouchableOpacity style={styles.backPill} onPress={handleGoBack} activeOpacity={0.8}>
          <Text style={styles.backPillText}>← AI Tools</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.resetPill} onPress={handleResetAll} activeOpacity={0.8}>
          <Text style={styles.resetPillText}>Reset</Text>
        </TouchableOpacity>
      </View>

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
          {/* WEB EDITORIAL HEADER */}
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

          {/* COLLAPSED INPUTS SUMMARY BANNER (Matches Web UX) */}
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
                activeOpacity={0.8}
              >
                <Text style={styles.editInputsBtnText}>Edit inputs</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* WEB-STYLE COMPOSER FORM */}
          {(!generatedEmail || !composerCollapsed) && (
            <View style={styles.composerForm}>
              {/* Signature Comic Speech Bubble Doodle Accent */}
              <View style={styles.doodleHintRow}>
                <View style={styles.doodleFace}>
                  <View style={styles.doodleEye} />
                  <View style={styles.doodleEye} />
                </View>
                <View style={styles.doodleBubble}>
                  <Text style={styles.doodleBubbleText}>Who should we send this to?</Text>
                </View>
              </View>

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
                        activeOpacity={0.8}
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
                  style={[styles.webInput, focusedField === 'to' && styles.webInputFocused]}
                  placeholder="jane@company.com"
                  placeholderTextColor="#94A3B8"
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
                    style={[styles.webInput, focusedField === 'cc' && styles.webInputFocused]}
                    placeholder="optional@company.com"
                    placeholderTextColor="#94A3B8"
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
                    style={[styles.webInput, focusedField === 'bcc' && styles.webInputFocused]}
                    placeholder="private@company.com"
                    placeholderTextColor="#94A3B8"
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
                  style={[styles.webInput, focusedField === 'subject' && styles.webInputFocused]}
                  placeholder="Quick idea for improving conversions"
                  placeholderTextColor="#94A3B8"
                  value={subjectHint}
                  onChangeText={setSubjectHint}
                  onFocus={() => setFocusedField('subject')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              {/* BODY + VOICE INPUT */}
              <View style={styles.fieldGroup}>
                <View style={styles.bodyHeaderRow}>
                  <Text style={styles.fieldLabel}>Body</Text>
                  <View style={styles.bodyToolsRow}>
                    <TouchableOpacity
                      style={[styles.voicePill, isListening && styles.voicePillActive]}
                      onPress={toggleListening}
                      activeOpacity={0.82}
                    >
                      <Image
                        source={ICON_MIC}
                        style={[styles.voiceIconImg, isListening && styles.voiceIconImgActive]}
                        resizeMode="contain"
                      />
                      <Text style={[styles.voicePillText, isListening && styles.voicePillTextActive]}>
                        {isListening ? 'Listening...' : 'Voice Input'}
                      </Text>
                    </TouchableOpacity>
                    {prompt.trim().length > 0 && (
                      <TouchableOpacity onPress={() => setPrompt('')} activeOpacity={0.7}>
                        <Text style={styles.clearLink}>Clear</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
                <TextInput
                  style={[
                    styles.webInput,
                    styles.webTextarea,
                    focusedField === 'body' && styles.webInputFocused,
                  ]}
                  multiline
                  textAlignVertical="top"
                  placeholder="What should this email accomplish?"
                  placeholderTextColor="#94A3B8"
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
                  style={[styles.webInput, focusedField === 'link' && styles.webInputFocused]}
                  placeholder="Optional CTA, link, deadline, or small detail to include."
                  placeholderTextColor="#94A3B8"
                  value={linkText}
                  onChangeText={setLinkText}
                  onFocus={() => setFocusedField('link')}
                  onBlur={() => setFocusedField(null)}
                />
              </View>

              {/* WEB MARIGOLD YELLOW GENERATE BUTTON */}
              <TouchableOpacity
                style={[styles.generateButton, generating && styles.generateButtonDisabled]}
                onPress={handleGenerateEmail}
                disabled={generating}
                activeOpacity={0.88}
              >
                {generating ? (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator size="small" color="#0F172A" />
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

          {/* FINISHED EMAIL PANEL (Matches Web Output Card) */}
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

              {/* SUBJECT BOX */}
              <View style={styles.subjectCard}>
                <Text style={styles.subjectEyebrow}>SUBJECT</Text>
                <Text style={styles.subjectValue} selectable>
                  {generatedEmail.subject}
                </Text>
              </View>

              {/* EMAIL BODY PREVIEW */}
              <View style={styles.emailPreviewBox}>
                <Text style={styles.emailPreviewText} selectable>
                  {generatedEmail.body}
                </Text>
              </View>

              {/* AMBER ACTION PILLS */}
              <View style={styles.actionPillsRow}>
                <TouchableOpacity
                  style={styles.amberActionPill}
                  onPress={() => {
                    const full = `Subject: ${generatedEmail.subject}\n\n${generatedEmail.body}`;
                    copyToClipboard(full, 'Email');
                    showToast('Email copied');
                  }}
                  activeOpacity={0.84}
                >
                  <Text style={styles.amberActionText}>Copy</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.amberActionPill}
                  onPress={() => {
                    copyToClipboard(generatedEmail.subject, 'Subject');
                    showToast('Subject copied');
                  }}
                  activeOpacity={0.84}
                >
                  <Text style={styles.amberActionText}>Copy Subject</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.amberActionPill}
                  onPress={handleDownloadText}
                  activeOpacity={0.84}
                >
                  <Text style={styles.amberActionText}>Download</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.amberActionPillLight}
                  onPress={() => {
                    setGeneratedEmail(null);
                    setComposerCollapsed(false);
                  }}
                  activeOpacity={0.84}
                >
                  <Text style={styles.amberActionText}>Clear</Text>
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
    backgroundColor: '#FFFFFF',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
  },
  backPill: {
    backgroundColor: '#FEF3C7',
    borderRadius: 99,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  backPillText: {
    fontSize: 13.5,
    fontWeight: '900',
    color: '#020617',
  },
  resetPill: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 99,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  resetPillText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },

  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 18,
  },

  // EDITORIAL HEADER
  heroHeader: {
    gap: 6,
  },
  eyebrow: {
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 3,
    color: '#B45309',
  },
  mainHeadline: {
    fontSize: 27,
    fontWeight: '900',
    lineHeight: 33,
    color: '#0F172A',
  },
  subHeadline: {
    fontSize: 14.5,
    fontWeight: '600',
    lineHeight: 21,
    color: '#64748B',
  },

  toastBanner: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: '#FFFBEB',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  toastBannerText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#92400E',
  },

  // COLLAPSED SUMMARY BANNER
  collapsedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: '#FFFBEB',
    padding: 16,
  },
  collapsedInfo: {
    flex: 1,
  },
  collapsedLabel: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 2,
    color: '#92400E',
  },
  collapsedMeta: {
    marginTop: 4,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#475569',
  },
  editInputsBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 99,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#FDE68A',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 1,
  },
  editInputsBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#020617',
  },

  // WEB-STYLE COMPOSER
  composerForm: {
    gap: 18,
    paddingTop: 2,
  },
  doodleHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  doodleFace: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: '#000000',
    backgroundColor: '#FFFBEB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  doodleEye: {
    width: 4.5,
    height: 4.5,
    borderRadius: 2.5,
    backgroundColor: '#000000',
  },
  doodleBubble: {
    borderWidth: 2,
    borderColor: '#000000',
    backgroundColor: '#FFFFFF',
    borderRadius: 99,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  doodleBubbleText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#000000',
  },

  toneSection: {
    gap: 8,
  },
  toneSectionLabel: {
    fontSize: 16,
    fontWeight: '800',
    color: '#000000',
  },
  toneRow: {
    flexDirection: 'row',
    gap: 8,
  },
  toneChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 99,
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderColor: '#FDE68A',
    alignItems: 'center',
  },
  toneChipActive: {
    backgroundColor: '#FFD23F',
    borderColor: '#000000',
  },
  toneChipText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#78350F',
  },
  toneChipTextActive: {
    color: '#000000',
    fontWeight: '900',
  },

  fieldGroup: {
    gap: 6,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 12,
  },
  fieldLabel: {
    fontSize: 20,
    fontWeight: '800',
    color: '#000000',
  },
  fieldLabelSmall: {
    fontSize: 17,
    fontWeight: '800',
    color: '#000000',
  },
  webInput: {
    borderWidth: 2,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 16,
    color: '#000000',
  },
  webInputFocused: {
    borderColor: '#2563EB',
  },
  webTextarea: {
    minHeight: 132,
    lineHeight: 24,
  },

  bodyHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bodyToolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  voicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  voicePillActive: {
    backgroundColor: '#DC2626',
    borderColor: '#DC2626',
  },
  voiceIconImg: {
    width: 14,
    height: 14,
    tintColor: '#0F172A',
  },
  voiceIconImgActive: {
    tintColor: '#FFFFFF',
  },
  voicePillText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A',
  },
  voicePillTextActive: {
    color: '#FFFFFF',
  },
  clearLink: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#64748B',
  },

  // SIGNATURE MARIGOLD YELLOW BUTTON
  generateButton: {
    height: 58,
    backgroundColor: '#FFD23F',
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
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
    fontSize: 20,
    fontWeight: '800',
    color: '#000000',
  },

  // GENERATED EMAIL OUTPUT PANEL
  generatedPanel: {
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
    gap: 14,
  },
  writingTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: '#0F172A',
  },
  skeletonBarShort: {
    height: 22,
    borderRadius: 99,
    backgroundColor: '#FEF3C7',
  },
  skeletonBoxLarge: {
    height: 160,
    borderRadius: 22,
    backgroundColor: '#FFFBEB',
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
    letterSpacing: 2.4,
    color: '#B45309',
  },
  panelTitle: {
    marginTop: 2,
    fontSize: 22,
    fontWeight: '900',
    color: '#0F172A',
  },
  regeneratePill: {
    backgroundColor: '#FEF3C7',
    borderRadius: 99,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  regeneratePillText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#020617',
  },
  subjectCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: '#FFFBEB',
    padding: 14,
  },
  subjectEyebrow: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.6,
    color: '#64748B',
  },
  subjectValue: {
    marginTop: 6,
    fontSize: 17,
    fontWeight: '900',
    color: '#0F172A',
  },
  emailPreviewBox: {
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    padding: 16,
    minHeight: 190,
  },
  emailPreviewText: {
    fontSize: 15.5,
    fontWeight: '600',
    lineHeight: 26,
    color: '#0F172A',
  },
  actionPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  amberActionPill: {
    backgroundColor: '#FCD34D',
    borderRadius: 99,
    paddingHorizontal: 16,
    paddingVertical: 10,
    shadowColor: '#F59E0B',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.16,
    shadowRadius: 6,
    elevation: 2,
  },
  amberActionPillLight: {
    backgroundColor: '#FEF3C7',
    borderRadius: 99,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  amberActionText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#000000',
  },
});
