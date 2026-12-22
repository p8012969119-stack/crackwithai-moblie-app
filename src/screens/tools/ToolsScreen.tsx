import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Image,
  ActivityIndicator,
  Platform,
  Animated,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS } from '../../constants/theme';
import { Icon } from '../../components/Icon';
import { aiApi } from '../../api/aiApi';
import { bookmarkApi } from '../../api/bookmarkApi';
import { useAuth } from '../../store/AuthContext';
import { AiTool } from '../../types';

export interface AIToolCardItem {
  id: string;
  name: string;
  category: 'writing' | 'image' | 'voice' | 'coding' | 'research' | 'productivity';
  categoryLabel: string;
  isFeatured?: boolean;
  description: string;
  useCasesCount: number;
  pricingType: 'free' | 'freemium' | 'pro';
  progressPercentage: number;
  actionText: string;
  actionToolMode: 'email' | 'voice' | 'image' | 'code' | 'chat';
  iconImage?: any;
  iconEmoji: string;
  isBookmarked?: boolean;
}

export interface CardTheme {
  cardBg: string;
  borderColor: string;
  accent: string;
  titleColor: string;
  descColor: string;
  badgeBg: string;
  badgeText: string;
  shadowColor: string;
}

const LOCAL_TOOL_IMAGES: Record<string, any> = {
  'email': require('../../assets/tools/ai-email-tool.png'),
  'voice': require('../../assets/tools/ai-voice-tool.png'),
  'image': require('../../assets/tools/ai-image-tool.png'),
  'code': require('../../assets/tools/ai-code-tool.png'),
};

const UNIFORM_CARD_THEME: CardTheme = {
  cardBg: '#FFFFFF',
  borderColor: '#E2E8F0',
  accent: '#4F46E5',
  titleColor: '#0F172A',
  descColor: '#475569',
  badgeBg: '#EEF2FF',
  badgeText: '#4F46E5',
  shadowColor: '#0F172A',
};

const CARD_THEMES: Record<string, CardTheme> = {
  code_generator: {
    cardBg: '#C084FC',
    borderColor: '#C084FC',
    accent: '#0F172A',
    titleColor: '#0F172A',
    descColor: '#334155',
    badgeBg: 'rgba(15, 23, 42, 0.78)',
    badgeText: '#FFFFFF',
    shadowColor: '#0F172A',
  },
  image_generator: {
    cardBg: '#F472B6',
    borderColor: '#F472B6',
    accent: '#0F172A',
    titleColor: '#0F172A',
    descColor: '#334155',
    badgeBg: 'rgba(15, 23, 42, 0.78)',
    badgeText: '#FFFFFF',
    shadowColor: '#0F172A',
  },
  email_writer: {
    cardBg: '#FBBF24',
    borderColor: '#FBBF24',
    accent: '#0F172A',
    titleColor: '#0F172A',
    descColor: '#334155',
    badgeBg: 'rgba(15, 23, 42, 0.78)',
    badgeText: '#FFFFFF',
    shadowColor: '#0F172A',
  },
  voice_generator: {
    cardBg: '#2DD4BF',
    borderColor: '#2DD4BF',
    accent: '#0F172A',
    titleColor: '#0F172A',
    descColor: '#334155',
    badgeBg: 'rgba(15, 23, 42, 0.78)',
    badgeText: '#FFFFFF',
    shadowColor: '#0F172A',
  },
};

const DEFAULT_TOOLS_DATA: AIToolCardItem[] = [
  {
    id: 'code_generator',
    name: 'AI Code Generator',
    category: 'coding',
    categoryLabel: 'AI CODING',
    isFeatured: true,
    description: 'Generate, refactor & debug code in seconds.',
    useCasesCount: 8,
    pricingType: 'free',
    progressPercentage: 90,
    actionText: 'Try Tool ↗',
    actionToolMode: 'code',
    iconImage: LOCAL_TOOL_IMAGES['code'],
    iconEmoji: '💻',
    isBookmarked: false,
  },
  {
    id: 'image_generator',
    name: 'AI Image Generator',
    category: 'image',
    categoryLabel: 'AI ART',
    isFeatured: true,
    description: 'Create photorealistic AI graphics & art.',
    useCasesCount: 8,
    pricingType: 'freemium',
    progressPercentage: 85,
    actionText: 'Try Tool ↗',
    actionToolMode: 'image',
    iconImage: LOCAL_TOOL_IMAGES['image'],
    iconEmoji: '🎨',
    isBookmarked: false,
  },
  {
    id: 'email_writer',
    name: 'AI Email Writer',
    category: 'writing',
    categoryLabel: 'AI WRITING',
    isFeatured: true,
    description: 'Draft professional emails & replies effortlessly.',
    useCasesCount: 8,
    pricingType: 'free',
    progressPercentage: 75,
    actionText: 'Try Tool ↗',
    actionToolMode: 'email',
    iconImage: LOCAL_TOOL_IMAGES['email'],
    iconEmoji: '✉️',
    isBookmarked: false,
  },
  {
    id: 'voice_generator',
    name: 'AI Voice Generator',
    category: 'voice',
    categoryLabel: 'AI VOICE',
    isFeatured: true,
    description: 'Convert text scripts into natural AI voice audio.',
    useCasesCount: 8,
    pricingType: 'freemium',
    progressPercentage: 80,
    actionText: 'Try Tool ↗',
    actionToolMode: 'voice',
    iconImage: LOCAL_TOOL_IMAGES['voice'],
    iconEmoji: '🎙️',
    isBookmarked: false,
  },
];

const CATEGORY_FILTERS = [
  { id: 'all', label: 'All Tools' },
  { id: 'coding', label: 'AI Coding' },
  { id: 'image', label: 'AI Image' },
  { id: 'writing', label: 'AI Email' },
  { id: 'voice', label: 'AI Voice' },
];

const FONT_FAMILY = Platform.OS === 'android' ? 'sans-serif' : 'System';
const FONT_FAMILY_MEDIUM = Platform.OS === 'android' ? 'sans-serif-medium' : 'System';

/* ANIMATED TOOL CARD COMPONENT WITH ZOOM EFFECT ON TOUCH */
const AnimatedToolCard: React.FC<{
  tool: AIToolCardItem;
  theme: CardTheme;
  cardHeight: number;
  onPress: () => void;
}> = ({ tool, theme, cardHeight, onPress }) => {
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scaleAnim, {
      toValue: 0.96,
      useNativeDriver: true,
      speed: 24,
      bounciness: 4,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
      speed: 24,
      bounciness: 4,
    }).start();
  };

  return (
    <Animated.View style={[{ transform: [{ scale: scaleAnim }] }, styles.cardWrapper]}>
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[
          styles.toolPastelCard,
          {
            backgroundColor: theme.cardBg,
            shadowColor: theme.shadowColor,
          },
        ]}
      >
        <View style={styles.toolCardImageContainer}>
          <Image
            source={
              tool.iconImage ||
              (tool.name.toLowerCase().includes('email') || tool.id.includes('email') || tool.category === 'writing'
                ? LOCAL_TOOL_IMAGES['email']
                : tool.name.toLowerCase().includes('voice') || tool.id.includes('voice') || tool.category === 'voice'
                ? LOCAL_TOOL_IMAGES['voice']
                : tool.name.toLowerCase().includes('image') || tool.id.includes('image') || tool.category === 'image'
                ? LOCAL_TOOL_IMAGES['image']
                : LOCAL_TOOL_IMAGES['code'])
            }
            style={styles.toolCardCoverImage}
            resizeMode="contain"
          />
          <View style={[styles.toolCardBadge, { backgroundColor: theme.badgeBg }]}>
            <Text style={[styles.toolCardBadgeText, { color: theme.badgeText }]}>{tool.categoryLabel}</Text>
          </View>
        </View>

        <View style={styles.toolCardBodyContent}>
          <Text style={[styles.pastelCardTitle, { color: theme.titleColor }]} numberOfLines={1}>
            {tool.name}
          </Text>
          <Text style={[styles.pastelCardSubtitle, { color: theme.descColor }]} numberOfLines={2}>
            {tool.description}
          </Text>

          <View style={styles.darkPillButton}>
            <Text style={styles.darkPillButtonText}>{tool.actionText}</Text>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
};

export const ToolsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { user } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [toolsData, setToolsData] = useState<AIToolCardItem[]>(DEFAULT_TOOLS_DATA);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [listHeight, setListHeight] = useState(0);

  const cardHeight = listHeight > 0
    ? Math.max(138, Math.floor((listHeight - 60) / 4))
    : 144;

  const fetchBackendTools = useCallback(async () => {
    try {
      const response = await aiApi.getTools();
      if (response?.data && Array.isArray(response.data) && response.data.length > 0) {
        const merged: AIToolCardItem[] = DEFAULT_TOOLS_DATA.map((localTool) => {
          const matchedBackend = response.data.find(
            (bTool: AiTool) =>
              (bTool.slug && bTool.slug.toLowerCase().includes(localTool.id)) ||
              bTool._id === localTool.id ||
              (bTool.name && bTool.name.toLowerCase().includes(localTool.name.toLowerCase().split(' ')[1] || ''))
          );
          if (matchedBackend) {
            return {
              ...localTool,
              name: matchedBackend.name || localTool.name,
              description: matchedBackend.description || localTool.description,
            };
          }
          return localTool;
        });

        setToolsData(merged);
      }
    } catch {
      // Fallback gracefully to DEFAULT_TOOLS_DATA
    }
  }, []);

  useEffect(() => {
    fetchBackendTools();
  }, [fetchBackendTools]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchBackendTools();
    setRefreshing(false);
  }, [fetchBackendTools]);

  const handleActionPress = (tool: AIToolCardItem) => {
    if (tool.actionToolMode === 'email') {
      navigation.navigate('AIEmailWriter');
    } else if (tool.actionToolMode === 'voice') {
      navigation.navigate('AIVoiceGenerator');
    } else if (tool.actionToolMode === 'image') {
      navigation.navigate('AIImageGenerator');
    } else if (tool.actionToolMode === 'code') {
      navigation.navigate('AICodeGenerator');
    } else {
      navigation.navigate('AITab', {
        activeTool: tool.actionToolMode,
        toolName: tool.name,
      });
    }
  };

  const filteredTools = toolsData.filter((tool) => {
    if (selectedCategory === 'all') return true;
    const str = `${tool.id} ${tool.name} ${tool.category} ${tool.categoryLabel}`.toLowerCase();
    if (selectedCategory === 'writing') return tool.category === 'writing' || str.includes('email');
    if (selectedCategory === 'image') return tool.category === 'image' || str.includes('image');
    if (selectedCategory === 'voice') return tool.category === 'voice' || str.includes('voice');
    if (selectedCategory === 'coding') return tool.category === 'coding' || str.includes('code');
    return tool.category === selectedCategory;
  });

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* 1. HEADER (NO AI MODEL SELECTOR) */}
      <View style={styles.headerContainer}>
        <View style={styles.headerTopRow}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => {
              if (navigation.canGoBack()) {
                navigation.goBack();
              } else {
                navigation.navigate('MainTabs');
              }
            }}
            activeOpacity={0.7}
          >
            <Text style={styles.backBtnText} numberOfLines={1}>Back</Text>
          </TouchableOpacity>

          <View style={styles.headerTitleCol}>
            <Text style={styles.headerSubtitleTag}>AI WORKSHOP</Text>
            <Text style={styles.headerMainTitle}>Explore AI tools</Text>
          </View>
          
          <View style={{ width: 38 }} />
        </View>

        {/* 2. CATEGORY FILTERS */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryScrollContent}
        >
          {CATEGORY_FILTERS.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                style={[styles.categoryChip, isSelected && styles.activeCategoryChip]}
                onPress={() => setSelectedCategory(cat.id)}
                activeOpacity={0.75}
              >
                <Text style={[styles.categoryChipText, isSelected && styles.activeCategoryChipText]}>
                  {cat.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* MAIN CONTENT AREA */}
      <View
        style={styles.listArea}
        onLayout={(e) => setListHeight(e.nativeEvent.layout.height)}
      >
        <ScrollView
          contentContainerStyle={styles.scrollListContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />
          }
        >
        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.loadingText}>Fetching AI Tools...</Text>
          </View>
        ) : filteredTools.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyTitle}>No AI Tools Found</Text>
            <Text style={styles.emptySubtitle}>Try adjusting your search query or filter category.</Text>
          </View>
        ) : (
          filteredTools.map((tool) => {
            const theme = CARD_THEMES[tool.id] || UNIFORM_CARD_THEME;

            return (
              <AnimatedToolCard
                key={tool.id}
                tool={tool}
                theme={theme}
                cardHeight={cardHeight}
                onPress={() => handleActionPress(tool)}
              />
            );
          })
        )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  headerContainer: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  backBtn: {
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  backBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerTitleCol: {
    flex: 1,
  },
  headerSubtitleTag: {
    fontSize: 10.5,
    fontFamily: FONT_FAMILY_MEDIUM,
    fontWeight: '800',
    color: '#6D28D9',
    letterSpacing: 0.8,
    marginBottom: 1,
  },
  headerMainTitle: {
    fontSize: 21,
    fontFamily: FONT_FAMILY_MEDIUM,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  categoryScrollContent: {
    gap: 8,
    paddingRight: 12,
  },
  categoryChip: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  activeCategoryChip: {
    backgroundColor: '#FFFFFF',
    borderColor: '#6D28D9',
    borderWidth: 1.5,
  },
  categoryChipText: {
    fontSize: 12.5,
    fontFamily: FONT_FAMILY,
    fontWeight: '600',
    color: '#334155',
  },
  activeCategoryChipText: {
    color: '#6D28D9',
    fontFamily: FONT_FAMILY_MEDIUM,
    fontWeight: '800',
  },
  listArea: {
    flex: 1,
  },
  scrollListContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 24,
    flexGrow: 1,
  },
  cardWrapper: {
    marginBottom: 14,
    width: '88%',
    maxWidth: 310,
    alignSelf: 'center',
  },
  toolPastelCard: {
    width: '100%',
    minHeight: 245,
    borderRadius: 22,
    padding: 12,
    justifyContent: 'space-between',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 5,
  },
  toolCardImageContainer: {
    width: '100%',
    height: 128,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    position: 'relative',
    marginBottom: 10,
  },
  toolCardCoverImage: {
    width: '100%',
    height: '100%',
  },
  toolCardBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  toolCardBadgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    fontFamily: FONT_FAMILY_MEDIUM,
  },
  toolCardBodyContent: {
    flex: 1,
    justifyContent: 'space-between',
  },
  pastelCardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
    marginBottom: 4,
    lineHeight: 20,
    fontFamily: FONT_FAMILY_MEDIUM,
  },
  pastelCardSubtitle: {
    fontSize: 12,
    fontWeight: '400',
    color: '#334155',
    lineHeight: 16,
    marginBottom: 10,
    fontFamily: FONT_FAMILY,
  },
  darkPillButton: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    alignSelf: 'flex-start',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 5,
    elevation: 3,
  },
  darkPillButtonText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: -0.1,
    fontFamily: FONT_FAMILY_MEDIUM,
  },
  loadingBox: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 10,
    color: '#64748B',
    fontSize: 13,
  },
  emptyContainer: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: FONT_FAMILY_MEDIUM,
    fontWeight: '700',
    color: '#0F172A',
  },
  emptySubtitle: {
    fontSize: 13,
    fontFamily: FONT_FAMILY,
    color: '#64748B',
    marginTop: 4,
  },
});
