import React from 'react';
import {
  ActivityIndicator,
  Image,
  ImageSourcePropType,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

export const ICON_MIC: ImageSourcePropType = require('../../assets/glass-icons/mic.png');
export const ICON_PLUS: ImageSourcePropType = require('../../assets/glass-icons/plus.png');
export const ICON_SPARKLES: ImageSourcePropType = require('../../assets/glass-icons/sparkles.png');
export const ICON_DOWNLOAD: ImageSourcePropType = require('../../assets/glass-icons/download.png');

export const TOOL_THEME = {
  bg: '#FFFFFF',
  surface: '#F8FAFC',
  card: '#FFFFFF',
  border: '#E2E8F0',
  violetBorder: '#DDD6FE',
  violet: '#6D28D9',
  violetLight: '#F5F3FF',
  violetPill: '#EDE9FE',
  violetText: '#5B21B6',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  placeholder: '#94A3B8',
};

interface ToolTopBarProps {
  title: string;
  onBack: () => void;
  onReset: () => void;
  backLabel?: string;
}

export const ToolTopBar: React.FC<ToolTopBarProps> = ({
  title,
  onBack,
  onReset,
  backLabel,
}) => (
  <View style={styles.topBar}>
    <TouchableOpacity
      style={backLabel ? styles.backTextBtn : styles.backCircleBtn}
      onPress={onBack}
      activeOpacity={0.8}
    >
      <Text style={backLabel ? styles.backTextLabel : styles.backArrowGlyph}>
        {backLabel || '‹'}
      </Text>
    </TouchableOpacity>

    <Text style={styles.topTitle} numberOfLines={1}>
      {title}
    </Text>

    <TouchableOpacity style={styles.resetBtn} onPress={onReset} activeOpacity={0.8}>
      <Text style={styles.resetBtnText}>Reset</Text>
    </TouchableOpacity>
  </View>
);

interface ToolBottomInputBarProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  isListening: boolean;
  onToggleListening: () => void;
  onSubmit: () => void;
  loading?: boolean;
  onPressPlus?: () => void;
  submitIcon?: ImageSourcePropType;
  maxLength?: number;
  bottomInset?: number;
}

export const ToolBottomInputBar: React.FC<ToolBottomInputBarProps> = ({
  value,
  onChangeText,
  placeholder,
  isListening,
  onToggleListening,
  onSubmit,
  loading = false,
  onPressPlus,
  submitIcon = ICON_SPARKLES,
  maxLength = 600,
  bottomInset = 0,
}) => {
  const hasText = value.trim().length > 0;

  return (
    <View style={[styles.dockWrapper, { paddingBottom: Math.max(bottomInset, 12) }]}>
      {isListening && (
        <View style={styles.listeningPill}>
          <View style={styles.listeningDot} />
          <Text style={styles.listeningText}>Listening... Tap mic again to stop</Text>
        </View>
      )}

      <View style={styles.dockShell}>
        {onPressPlus ? (
          <TouchableOpacity
            style={styles.plusBtn}
            onPress={onPressPlus}
            activeOpacity={0.82}
          >
            <Image source={ICON_PLUS} style={styles.plusIcon} resizeMode="contain" />
          </TouchableOpacity>
        ) : null}

        <TextInput
          style={styles.textInput}
          multiline
          maxLength={maxLength}
          placeholder={isListening ? 'Speak now...' : placeholder}
          placeholderTextColor={TOOL_THEME.placeholder}
          value={value}
          onChangeText={onChangeText}
        />

        <TouchableOpacity
          style={[styles.micBtn, isListening && styles.micBtnActive]}
          onPress={onToggleListening}
          activeOpacity={0.82}
          accessibilityLabel="Voice input"
        >
          <Image
            source={ICON_MIC}
            style={[styles.micIcon, isListening && styles.micIconActive]}
            resizeMode="contain"
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.sendBtn,
            (!hasText || loading) && styles.sendBtnDisabled,
          ]}
          onPress={onSubmit}
          disabled={loading}
          activeOpacity={0.86}
          accessibilityLabel="Generate"
        >
          {loading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Image source={submitIcon} style={styles.sendIcon} resizeMode="contain" />
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  topBar: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: TOOL_THEME.bg,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  backCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 14,
    backgroundColor: TOOL_THEME.surface,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backArrowGlyph: {
    fontSize: 24,
    fontWeight: '600',
    color: TOOL_THEME.textPrimary,
    marginTop: Platform.OS === 'ios' ? -2 : -3,
  },
  backTextBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: TOOL_THEME.violetLight,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
  },
  backTextLabel: {
    fontSize: 13.5,
    fontWeight: '800',
    color: TOOL_THEME.violet,
  },
  topTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: TOOL_THEME.textPrimary,
  },
  resetBtn: {
    paddingHorizontal: 13,
    height: 34,
    borderRadius: 12,
    backgroundColor: TOOL_THEME.violetLight,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: TOOL_THEME.violet,
  },

  dockWrapper: {
    paddingHorizontal: 14,
    paddingTop: 8,
    backgroundColor: TOOL_THEME.bg,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  listeningPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 99,
    marginBottom: 8,
  },
  listeningDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#DC2626',
  },
  listeningText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B91C1C',
  },
  dockShell: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 28,
    paddingVertical: 7,
    paddingHorizontal: 8,
    backgroundColor: TOOL_THEME.surface,
    borderWidth: 1.5,
    borderColor: TOOL_THEME.violetBorder,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
    gap: 8,
  },
  plusBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusIcon: {
    width: 18,
    height: 18,
    tintColor: TOOL_THEME.violet,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    color: TOOL_THEME.textPrimary,
    maxHeight: 92,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  micBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micBtnActive: {
    backgroundColor: '#EF4444',
    borderColor: '#EF4444',
  },
  micIcon: {
    width: 19,
    height: 19,
    tintColor: '#475569',
  },
  micIconActive: {
    tintColor: '#FFFFFF',
  },
  sendBtn: {
    width: 44,
    height: 42,
    borderRadius: 16,
    backgroundColor: TOOL_THEME.violet,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: TOOL_THEME.violet,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.24,
    shadowRadius: 6,
    elevation: 3,
  },
  sendBtnDisabled: {
    backgroundColor: '#A78BFA',
  },
  sendIcon: {
    width: 19,
    height: 19,
    tintColor: '#FFFFFF',
  },
});
