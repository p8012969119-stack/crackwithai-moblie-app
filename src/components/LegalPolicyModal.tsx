import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export type LegalTab = 'terms' | 'privacy';

interface LegalPolicyModalProps {
  visible: boolean;
  initialTab?: LegalTab;
  onClose: () => void;
}

const SANS_FONT = Platform.OS === 'android' ? 'sans-serif' : undefined;
const SANS_MEDIUM = Platform.OS === 'android' ? 'sans-serif-medium' : undefined;

const TERMS_SECTIONS = [
  {
    title: '1. Acceptance of Terms',
    body: 'By creating an account, signing in, or using CrackWithAI on Android, iOS, or Web, you agree to comply with these Terms & Conditions. If you do not agree, please discontinue use of the service.',
  },
  {
    title: '2. Account & Eligibility',
    body: 'You are responsible for maintaining the confidentiality of your login credentials and all activities under your account. Please provide accurate registration details and notify us immediately of any unauthorized access.',
  },
  {
    title: '3. Courses, AI Tools & Certificates',
    body: 'CrackWithAI provides interactive coding courses, AI productivity tools, quizzes, and verified certificates. Certificates are awarded only upon meeting the required course and assessment completion criteria.',
  },
  {
    title: '4. Subscriptions & Payments',
    body: 'Premium plans and features are billed as displayed at checkout. All payments are processed securely through authorized payment partners. Refunds, if applicable, follow our published billing policy.',
  },
  {
    title: '5. Acceptable Use',
    body: 'You agree not to misuse the platform, attempt unauthorized access, scrape content, share account credentials, or use AI tools to generate harmful, unlawful, or infringing material.',
  },
  {
    title: '6. Intellectual Property',
    body: 'All CrackWithAI branding, curriculum, UI designs, code playgrounds, and original learning materials remain the intellectual property of CrackWithAI and may not be redistributed without permission.',
  },
];

const PRIVACY_SECTIONS = [
  {
    title: '1. Information We Collect',
    body: 'We collect information you provide directly—such as your name, email address, language preference, and learning progress—along with basic device diagnostics needed to keep the app fast and reliable.',
  },
  {
    title: '2. How We Use Your Data',
    body: 'Your data is used to authenticate your account, sync course progress, streaks, and certificates across devices, send daily learning reminders (when enabled), and improve AI tool responses.',
  },
  {
    title: '3. Data Storage & Security',
    body: 'Passwords are encrypted using industry-standard hashing, and API traffic is transmitted over HTTPS. We do not sell your personal information to third parties.',
  },
  {
    title: '4. AI Tools & Third-Party Services',
    body: 'Prompts submitted to AI tools are processed securely through our backend AI providers solely to generate your requested output. Payment details are handled directly by certified payment gateways.',
  },
  {
    title: '5. Notifications & Preferences',
    body: 'You can manage daily learning reminders, quiz alerts, and notification preferences anytime from your Profile settings.',
  },
  {
    title: '6. Contact & Account Requests',
    body: 'For data access, correction, or account deletion requests, please contact our support team through the Help & Support section in the app or email support@crackwithai.com.',
  },
];

export const LegalPolicyModal: React.FC<LegalPolicyModalProps> = ({
  visible,
  initialTab = 'terms',
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<LegalTab>(initialTab);

  useEffect(() => {
    if (visible) {
      setActiveTab(initialTab);
    }
  }, [visible, initialTab]);

  const sections = activeTab === 'terms' ? TERMS_SECTIONS : PRIVACY_SECTIONS;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <SafeAreaView style={styles.sheet} edges={['bottom']}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <View style={styles.headerTextWrap}>
              <Text style={styles.headerTitle}>
                {activeTab === 'terms' ? 'Terms & Conditions' : 'Privacy Policy'}
              </Text>
              <Text style={styles.headerSubtitle}>CrackWithAI • Updated December 2026</Text>
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.tabsRow}>
            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'terms' && styles.tabBtnActive]}
              onPress={() => setActiveTab('terms')}
              activeOpacity={0.8}
            >
              <Text style={[styles.tabText, activeTab === 'terms' && styles.tabTextActive]}>
                Terms & Conditions
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabBtn, activeTab === 'privacy' && styles.tabBtnActive]}
              onPress={() => setActiveTab('privacy')}
              activeOpacity={0.8}
            >
              <Text style={[styles.tabText, activeTab === 'privacy' && styles.tabTextActive]}>
                Privacy Policy
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {sections.map((section) => (
              <View key={section.title} style={styles.sectionCard}>
                <Text style={styles.sectionTitle}>{section.title}</Text>
                <Text style={styles.sectionBody}>{section.body}</Text>
              </View>
            ))}
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.doneBtn} onPress={onClose} activeOpacity={0.85}>
              <Text style={styles.doneBtnText}>I Understand</Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(24, 16, 38, 0.48)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    maxHeight: '86%',
    paddingTop: 10,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D9CFE8',
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingBottom: 12,
  },
  headerTextWrap: {
    flex: 1,
    paddingRight: 12,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#30243E',
    fontFamily: SANS_MEDIUM,
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#8B7C9C',
    marginTop: 2,
    fontFamily: SANS_FONT,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F5F0FD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: {
    fontSize: 15,
    color: '#5F4396',
    fontWeight: '700',
  },
  tabsRow: {
    flexDirection: 'row',
    paddingHorizontal: 22,
    paddingBottom: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F0E9FC',
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#F5F0FD',
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: '#7655B8',
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#6E5A8A',
    fontFamily: SANS_MEDIUM,
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    paddingHorizontal: 22,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 12,
  },
  sectionCard: {
    backgroundColor: '#FAF8FE',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#ECE4F8',
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#30243E',
    marginBottom: 6,
    fontFamily: SANS_MEDIUM,
  },
  sectionBody: {
    fontSize: 13,
    lineHeight: 20,
    color: '#645675',
    fontFamily: SANS_FONT,
  },
  footer: {
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 14,
    borderTopWidth: 1,
    borderTopColor: '#F0E9FC',
  },
  doneBtn: {
    backgroundColor: '#7655B8',
    borderRadius: 16,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    fontFamily: SANS_MEDIUM,
  },
});
