import React from 'react';
import {
  ActivityIndicator,
  Image,
  ImageSourcePropType,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

export const ICON_MIC: ImageSourcePropType = require('../../assets/glass-icons/mic.png');
export const ICON_PLUS: ImageSourcePropType = require('../../assets/glass-icons/plus.png');
export const ICON_ARROW_UP: ImageSourcePropType = require('../../assets/glass-icons/arrow_up.png');
export const ICON_SEND: ImageSourcePropType = require('../../assets/glass-icons/send.png');
export const ICON_SPARKLES: ImageSourcePropType = require('../../assets/glass-icons/sparkles.png');
export const ICON_DOWNLOAD: ImageSourcePropType = require('../../assets/glass-icons/download.png');
export const ICON_COPY: ImageSourcePropType = require('../../assets/glass-icons/copy.png');
export const ICON_EYE: ImageSourcePropType = require('../../assets/glass-icons/eye.png');
export const ICON_CLEAR: ImageSourcePropType = require('../../assets/glass-icons/clear.png');
export const ICON_WAND: ImageSourcePropType = require('../../assets/glass-icons/wand.png');
export const ICON_STOP: ImageSourcePropType = require('../../assets/glass-icons/stop.png');

export const ICON_TOOL_CODE: ImageSourcePropType = require('../../assets/glass-icons/tool_code.png');
export const ICON_TOOL_IMAGE: ImageSourcePropType = require('../../assets/glass-icons/tool_image.png');
export const ICON_TOOL_VOICE: ImageSourcePropType = require('../../assets/glass-icons/tool_voice.png');
export const ICON_TOOL_EMAIL: ImageSourcePropType = require('../../assets/glass-icons/tool_email.png');

export const TOOL_THEME = {
  bg: '#FFFFFF',
  surface: '#F8FAFC',
  card: '#FFFFFF',
  border: '#E2E8F0',
  violetBorder: '#DDD6FE',
  violet: '#6355E6',
  violetDark: '#5B21B6',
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

export interface ToolInputPill {
  key: string;
  icon?: ImageSourcePropType;
  label: string;
  onPress?: () => void;
  variant?: 'violet' | 'neutral';
  showChevron?: boolean;
  tintIcon?: boolean;
}

interface ToolBottomInputBarProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  isListening: boolean;
  onToggleListening: () => void;
  onSubmit: () => void;
  loading?: boolean;
  onPressPlus?: () => void;
  onPressAttach?: () => void;
  toolIcon?: ImageSourcePropType;
  modeLabel?: string;
  onPressMode?: () => void;
  ideasLabel?: string;
  extraPills?: ToolInputPill[];
  submitIcon?: 'send' | 'arrow';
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
  onPressAttach,
  toolIcon,
  modeLabel,
  onPressMode,
  ideasLabel = 'Ideas',
  extraPills = [],
  submitIcon = 'send',
  maxLength = 600,
  bottomInset = 0,
}) => {
  const hasText = value.trim().length > 0;
  const activeSubmitIcon = submitIcon === 'arrow' ? ICON_ARROW_UP : ICON_SEND;

  const pills: ToolInputPill[] = [];
  if (toolIcon || modeLabel) {
    pills.push({
      key: 'primary-mode',
      icon: toolIcon,
      label: modeLabel || '',
      onPress: onPressMode,
      variant: 'violet',
      showChevron: Boolean(onPressMode),
      tintIcon: true,
    });
  }
  for (const p of extraPills) {
    pills.push(p);
  }
  if (onPressPlus) {
    pills.push({
      key: 'ideas',
      icon: ICON_SPARKLES,
      label: ideasLabel,
      onPress: onPressPlus,
      variant: 'neutral',
      showChevron: false,
      tintIcon: true,
    });
  }

  return (
    <View style={[styles.dockWrapper, { paddingBottom: Math.max(bottomInset, 12) }]}>
      {isListening && (
        <View style={styles.listeningPill}>
          <View style={styles.listeningDot} />
          <Text style={styles.listeningText}>Listening... Speak now (tap stop when done)</Text>
        </View>
      )}

      <View style={styles.dockShell}>
        <View style={styles.inputRow}>
          <TextInput
            style={styles.textInput}
            multiline
            maxLength={maxLength}
            placeholder={isListening ? 'Listening... speak now' : placeholder}
            placeholderTextColor={TOOL_THEME.placeholder}
            value={value}
            onChangeText={onChangeText}
          />
          {value.length > 0 && !loading && (
            <TouchableOpacity
              style={styles.clearBtn}
              onPress={() => onChangeText('')}
              activeOpacity={0.75}
              accessibilityLabel="Clear prompt"
            >
              <Image source={ICON_CLEAR} style={styles.clearIcon} resizeMode="contain" />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.actionsRow}>
          {onPressAttach && (
            <TouchableOpacity
              style={styles.attachPlusBtn}
              onPress={onPressAttach}
              activeOpacity={0.8}
              accessibilityLabel="Add files, PDF, or pages"
            >
              <Image source={ICON_PLUS} style={styles.attachPlusIcon} resizeMode="contain" />
            </TouchableOpacity>
          )}
          <View style={styles.leftScrollWrap}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.leftActions}
            >
              {pills.map((pill) => {
                const isViolet = pill.variant !== 'neutral';
                return (
                  <TouchableOpacity
                    key={pill.key}
                    style={[styles.pillBase, isViolet ? styles.modeBtn : styles.ideasBtn]}
                    onPress={pill.onPress}
                    disabled={!pill.onPress}
                    activeOpacity={pill.onPress ? 0.8 : 1}
                    accessibilityLabel={pill.label || 'Tool option'}
                  >
                    {pill.icon ? (
                      <Image
                        source={pill.icon}
                        style={[
                          styles.pillIcon,
                          pill.tintIcon !== false && (isViolet ? styles.pillIconViolet : styles.pillIconViolet),
                        ]}
                        resizeMode="contain"
                      />
                    ) : null}
                    {pill.label ? (
                      <Text
                        style={isViolet ? styles.modeBtnText : styles.ideasBtnText}
                        numberOfLines={1}
                      >
                        {pill.label}
                      </Text>
                    ) : null}
                    {pill.showChevron ? <Text style={styles.modeBtnChevron}>▾</Text> : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.rightActions}>
            <TouchableOpacity
              style={[styles.micBtn, isListening && styles.micBtnActive]}
              onPress={onToggleListening}
              activeOpacity={0.78}
              accessibilityLabel={isListening ? 'Stop voice input' : 'Voice input'}
            >
              <Image
                source={isListening ? ICON_STOP : ICON_MIC}
                style={[styles.micIcon, isListening && styles.micIconActive]}
                resizeMode="contain"
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.sendCircleBtn,
                (!hasText || loading) && styles.sendCircleBtnSoft,
              ]}
              onPress={onSubmit}
              disabled={loading}
              activeOpacity={0.86}
              accessibilityLabel="Generate"
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Image source={activeSubmitIcon} style={styles.sendArrowIcon} resizeMode="contain" />
              )}
            </TouchableOpacity>
          </View>
        </View>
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
    borderRadius: 24,
    paddingTop: 10,
    paddingBottom: 10,
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: TOOL_THEME.violetBorder,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
    gap: 8,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
    color: TOOL_THEME.textPrimary,
    minHeight: 34,
    maxHeight: 96,
    paddingVertical: 3,
    paddingHorizontal: 2,
  },
  clearBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearIcon: {
    width: 12,
    height: 12,
    tintColor: '#64748B',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  leftScrollWrap: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
  },
  leftActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingRight: 4,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  pillBase: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 17,
    flexShrink: 0,
  },
  modeBtn: {
    backgroundColor: TOOL_THEME.violetLight,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
  },
  pillIcon: {
    width: 15,
    height: 15,
  },
  pillIconViolet: {
    tintColor: TOOL_THEME.violet,
  },
  modeBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: TOOL_THEME.violetText,
  },
  modeBtnChevron: {
    fontSize: 11,
    fontWeight: '800',
    color: TOOL_THEME.violet,
    marginTop: -1,
  },
  ideasBtn: {
    backgroundColor: TOOL_THEME.surface,
    borderWidth: 1,
    borderColor: TOOL_THEME.border,
  },
  ideasBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: TOOL_THEME.textSecondary,
  },
  micBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: TOOL_THEME.surface,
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
    width: 15,
    height: 15,
    tintColor: '#FFFFFF',
  },
  sendCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#6355E6',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#6355E6',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  sendCircleBtnSoft: {
    backgroundColor: '#948CF0',
    shadowOpacity: 0.12,
  },
  sendArrowIcon: {
    width: 18,
    height: 18,
    tintColor: '#FFFFFF',
  },
  attachPlusBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: TOOL_THEME.violetLight,
    borderWidth: 1,
    borderColor: TOOL_THEME.violetBorder,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  attachPlusIcon: {
    width: 16,
    height: 16,
    tintColor: TOOL_THEME.violet,
  },
});
