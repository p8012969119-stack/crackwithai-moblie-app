import React, {useState, useEffect, useRef, useCallback} from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Modal,
  Image,
  AccessibilityInfo,
} from 'react-native';
import {SafeAreaView, useSafeAreaInsets} from 'react-native-safe-area-context';
import {useFocusEffect} from '@react-navigation/native';
import {aiApi, WorkspaceModel} from '../../api/aiApi';
import {ApiError} from '../../api/client';
import {useAuth} from '../../store/AuthContext';
import {storage} from '../../services/storage';
import {speechRecognition} from '../../services/speechRecognition';
import {copyToClipboard} from '../../utils/clipboard';
import {WorkshopThinking} from '../../components/WorkshopThinking';
import {WorkshopMessage} from '../../components/WorkshopMessage';
import {Icon} from '../../components/Icon';

interface ChatMessage {id: string; sender: 'user' | 'ai'; text: string; model?: string}
interface Conversation {id: string; title: string; messages: ChatMessage[]; modelId: string; updatedAt: string}
type Props = {route?: {params?: {initialPrompt?: string}}; navigation: {navigate: (screen: string) => void; goBack: () => void}};

const WEB_WORKSPACE_MODELS: WorkspaceModel[] = [
  {id: 'gemini', name: 'Gemini', provider: 'Google AI', apiModel: 'gemini', providerModel: 'gemini'},
  {id: 'groq', name: 'Groq', provider: 'Groq', apiModel: 'groq', providerModel: 'groq'},
  {id: 'cwa-free', name: 'CrackWithAI', provider: 'CrackWithAI Free', apiModel: 'cwa-free', providerModel: 'cwa-free'},
  {id: 'cerebras', name: 'Cerebras', provider: 'Cerebras', apiModel: 'cerebras', providerModel: 'cerebras'},
  {id: 'mistral', name: 'Mistral', provider: 'Mistral', apiModel: 'mistral', providerModel: 'mistral'},
  {id: 'nvidia', name: 'NVIDIA', provider: 'NVIDIA AI', apiModel: 'nvidia', providerModel: 'nvidia'},
  {id: 'cohere', name: 'Cohere', provider: 'Cohere', apiModel: 'cohere', providerModel: 'cohere'},
];

const normalizeWebModels = (apiModels: WorkspaceModel[]): WorkspaceModel[] => {
  return WEB_WORKSPACE_MODELS.map((webModel) => {
    const match = apiModels.find((m) => {
      const id = (m.id || '').toLowerCase();
      const api = (m.apiModel || '').toLowerCase();
      const name = (m.name || '').toLowerCase();
      return (
        id === webModel.id ||
        api === webModel.apiModel ||
        (webModel.id === 'cwa-free' && (id.includes('cwa') || id.includes('crackwithai'))) ||
        name.includes(webModel.name.toLowerCase())
      );
    });
    return match
      ? {
          ...webModel,
          apiModel: match.apiModel || webModel.apiModel,
          providerModel: match.providerModel || webModel.providerModel,
        }
      : webModel;
  });
};

const VectorMicIcon = ({color}: {color: string}) => (
  <View style={{width: 18, height: 18, alignItems: 'center', justifyContent: 'center'}}>
    <View style={{width: 7, height: 10, borderRadius: 3.5, borderWidth: 1.7, borderColor: color, marginBottom: -3}} />
    <View style={{width: 12, height: 6, borderBottomLeftRadius: 6, borderBottomRightRadius: 6, borderWidth: 1.7, borderTopWidth: 0, borderColor: color}} />
    <View style={{width: 1.7, height: 2.5, backgroundColor: color}} />
    <View style={{width: 7, height: 1.7, borderRadius: 1, backgroundColor: color}} />
  </View>
);

const VectorSendIcon = ({color}: {color: string}) => (
  <View style={{width: 16, height: 16, alignItems: 'center', justifyContent: 'center'}}>
    <View style={{width: 7.5, height: 7.5, borderTopWidth: 2, borderLeftWidth: 2, borderColor: color, transform: [{rotate: '45deg'}], marginBottom: -4}} />
    <View style={{width: 2, height: 10, borderRadius: 1, backgroundColor: color}} />
  </View>
);

const VectorChevronDown = ({color}: {color: string}) => (
  <View style={{width: 10, height: 10, alignItems: 'center', justifyContent: 'center'}}>
    <View style={{width: 5.5, height: 5.5, borderRightWidth: 1.7, borderBottomWidth: 1.7, borderColor: color, transform: [{rotate: '45deg'}], marginTop: -2}} />
  </View>
);

const VectorPlusIcon = ({color, size = 14}: {color: string; size?: number}) => (
  <View style={{width: size, height: size, alignItems: 'center', justifyContent: 'center'}}>
    <View style={{position: 'absolute', width: size, height: 2, borderRadius: 1, backgroundColor: color}} />
    <View style={{position: 'absolute', width: 2, height: size, borderRadius: 1, backgroundColor: color}} />
  </View>
);

const VectorCloseIcon = ({color, size = 13}: {color: string; size?: number}) => (
  <View style={{width: size, height: size, alignItems: 'center', justifyContent: 'center'}}>
    <View style={{position: 'absolute', width: size, height: 1.8, borderRadius: 1, backgroundColor: color, transform: [{rotate: '45deg'}]}} />
    <View style={{position: 'absolute', width: size, height: 1.8, borderRadius: 1, backgroundColor: color, transform: [{rotate: '-45deg'}]}} />
  </View>
);

const VectorCopyIcon = ({color}: {color: string}) => (
  <View style={{width: 13, height: 13, position: 'relative'}}>
    <View style={{position: 'absolute', top: 0, left: 0, width: 8, height: 9, borderRadius: 2, borderWidth: 1.3, borderColor: color}} />
    <View style={{position: 'absolute', bottom: 0, right: 0, width: 8, height: 9, borderRadius: 2, borderWidth: 1.3, borderColor: color, backgroundColor: '#F8FAFC'}} />
  </View>
);

const STARTER_PROMPTS = [
  {icon: '🚀', label: '7-day AI learning plan', prompt: 'Create a 7-day AI learning roadmap for me.'},
  {icon: '💡', label: 'Explain ML simply', prompt: 'Explain machine learning simply with a real-world example.'},
  {icon: '⚡', label: 'JavaScript helper function', prompt: 'Write a clean JavaScript function to handle async retries.'},
  {icon: '📝', label: 'Summarize into key points', prompt: 'Summarize this key concept into 3 bullet points.'},
];

const readHistory = (raw: string | null): Conversation[] => {
  try {
    const data: unknown = JSON.parse(raw || '[]');
    return Array.isArray(data) ? data.filter((c): c is Conversation => c && typeof c.id === 'string' && typeof c.title === 'string' && Array.isArray(c.messages) && c.messages.every((m: ChatMessage) => typeof m.id === 'string' && typeof m.text === 'string' && ['user', 'ai'].includes(m.sender))).slice(0, 20) : [];
  } catch {
    return [];
  }
};

const FONT_FAMILY = Platform.OS === 'android' ? 'sans-serif' : 'System';
const FONT_FAMILY_MEDIUM = Platform.OS === 'android' ? 'sans-serif-medium' : 'System';

const getModelBrand = (modelId: string = '', provider: string = '', name: string = '') => {
  const key = `${modelId} ${provider} ${name}`.toLowerCase();
  if (key.includes('crackwithai') || key.includes('cwa')) {
    return { badgeColor: '#6C5CE7', icon: require('../../assets/images/logo/crackwithai.png') };
  }
  if (key.includes('gemini') || key.includes('google')) {
    return { badgeColor: '#4285F4', icon: require('../../assets/images/models/gemini.png') };
  }
  if (key.includes('claude') || key.includes('anthropic')) {
    return { badgeColor: '#D97706', icon: require('../../assets/tool-logos/claude.png') };
  }
  if (key.includes('groq')) {
    return { badgeColor: '#F59E0B', icon: require('../../assets/images/models/groq.png') };
  }
  if (key.includes('openai') || key.includes('gpt') || key.includes('chatgpt')) {
    return { badgeColor: '#10A37F', icon: require('../../assets/tool-logos/chatgpt.png') };
  }
  if (key.includes('deepseek')) {
    return { badgeColor: '#0284C7', icon: require('../../assets/tool-logos/copilot.png') };
  }
  if (key.includes('mistral')) {
    return { badgeColor: '#FF7000', icon: require('../../assets/images/models/mistral.png') };
  }
  if (key.includes('cerebras')) {
    return { badgeColor: '#EC4899', icon: require('../../assets/images/models/cerebras.png') };
  }
  if (key.includes('cohere')) {
    return { badgeColor: '#34D399', icon: require('../../assets/images/models/cohere.png') };
  }
  if (key.includes('nvidia')) {
    return { badgeColor: '#76B900', icon: require('../../assets/images/models/nvidia.png') };
  }
  return { badgeColor: '#6C5CE7', icon: require('../../assets/images/logo/crackwithai.png') };
};

export const AIScreen = ({route}: Props) => {
  const {user} = useAuth();
  const insets = useSafeAreaInsets();
  const [models, setModels] = useState<WorkspaceModel[]>(WEB_WORKSPACE_MODELS);
  const [selectedId, setSelectedId] = useState(WEB_WORKSPACE_MODELS[0].id);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState('');
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [picker, setPicker] = useState<'model' | 'history' | null>(null);
  const [inputFocused, setInputFocused] = useState(false);
  const [voice, setVoice] = useState<'idle' | 'starting' | 'listening'>('idle');
  const [voiceError, setVoiceError] = useState('');
  const [reduceMotion, setReduceMotion] = useState(false);
  const [screenActive, setScreenActive] = useState(false);

  const scroll = useRef<ScrollView>(null);
  const input = useRef<TextInput>(null);
  const request = useRef<AbortController | null>(null);
  const modelRequest = useRef<AbortController | null>(null);
  const historyRef = useRef<Conversation[]>([]);
  const historyReady = useRef(false);
  const activeId = useRef(`chat-${Date.now()}`);
  const saveQueue = useRef(Promise.resolve());
  const mounted = useRef(true);

  const selected = models.find(model => model.id === selectedId);
  const storageKey = `@crackwithai_workshop_${user?._id || 'signed-out'}`;

  const loadModels = useCallback(async () => {
    modelRequest.current?.abort(); const controller = new AbortController(); modelRequest.current = controller;
    setModelsLoading(true); setModelsError('');
    try {
      const response = await aiApi.getModels(controller.signal);
      if (controller.signal.aborted) return;
      const synced = normalizeWebModels(response.data || []);
      setModels(synced);
      setSelectedId(previous => synced.some(model => model.id === previous) ? previous : synced[0].id);
    } catch {
      if (!controller.signal.aborted) {
        setModels(WEB_WORKSPACE_MODELS);
        setSelectedId(previous => WEB_WORKSPACE_MODELS.some(model => model.id === previous) ? previous : WEB_WORKSPACE_MODELS[0].id);
      }
    } finally {
      if (!controller.signal.aborted) setModelsLoading(false);
    }
  }, []);

  useEffect(() => {
    let live = true; historyReady.current = false; request.current?.abort(); request.current = null; setBusy(false); setMessages([]); setConversations([]); historyRef.current = []; activeId.current = `chat-${Date.now()}`;
    void storage.getItem(storageKey).then(raw => {if (live) {const records = readHistory(raw); historyRef.current = records; setConversations(records); historyReady.current = true;}});
    return () => {live = false;};
  }, [storageKey]);

  useEffect(() => {
    mounted.current = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    const speechSub = speechRecognition.subscribe((event) => {
      if (!mounted.current) return;
      if (event.error) {
        setVoice('idle');
        setVoiceError(event.error);
        return;
      }
      if (event.text) {
        setPrompt(event.text);
      }
      if (event.final) {
        setVoice('idle');
      }
    });
    return () => {
      mounted.current = false;
      listener.remove();
      speechSub.remove();
    };
  }, []);

  useEffect(() => {if (route?.params?.initialPrompt) setPrompt(route.params.initialPrompt);}, [route?.params?.initialPrompt]);

  const cancelVoice = useCallback(() => {speechRecognition.cancel(); setVoice('idle');}, []);

  useFocusEffect(useCallback(() => {
    setScreenActive(true);
    void loadModels();
    return () => {
      setScreenActive(false);
      modelRequest.current?.abort();
      if (request.current) {request.current.abort(); request.current = null; setBusy(false); setError('Reply paused.');}
      cancelVoice();
    };
  }, [loadModels, cancelVoice]));

  const commitMessages = (next: ChatMessage[], modelId: string) => {
    setMessages(next);
    if (!next.length) return;
    const record = {id: activeId.current, title: next[0].text.slice(0, 70), messages: next.slice(-100), modelId, updatedAt: new Date().toISOString()};
    const records = [record, ...historyRef.current.filter(item => item.id !== record.id)].slice(0, 20);
    historyRef.current = records; setConversations(records);
    saveQueue.current = saveQueue.current.then(() => storage.setItem(storageKey, JSON.stringify(records))).catch(() => {});
  };

  const deleteConversation = (id: string) => {
    const records = historyRef.current.filter(item => item.id !== id);
    historyRef.current = records;
    setConversations(records);
    saveQueue.current = saveQueue.current.then(() => storage.setItem(storageKey, JSON.stringify(records))).catch(() => {});
    if (activeId.current === id) {
      activeId.current = `chat-${Date.now()}`;
      setMessages([]);
      setPrompt('');
    }
  };

  const toggleVoice = async () => {
    if (busy) return;
    if (voice !== 'idle') {
      speechRecognition.stop();
      setVoice('idle');
      return;
    }
    setVoiceError('');
    setVoice('starting');
    const started = await speechRecognition.start();
    if (!mounted.current) return;
    setVoice(started ? 'listening' : 'idle');
  };

  const send = async (retry = false) => {
    if (request.current || !selected || voice !== 'idle' || !historyReady.current) return;
    const text = retry ? messages[messages.length - 1]?.text : prompt.trim();
    if (!text || (retry && messages[messages.length - 1]?.sender !== 'user')) return;
    const previous = retry ? messages.slice(0, -1) : messages;
    const next: ChatMessage[] = retry ? messages : [...messages, {id: `user-${Date.now()}`, sender: 'user', text}];
    const controller = new AbortController(); request.current = controller; setBusy(true); setError('');
    if (!retry) {setPrompt('');}
    commitMessages(next, selected.id); const model = selected;
    try {
      const result = await aiApi.chat(text, previous.map(message => ({role: message.sender === 'user' ? 'user' : 'assistant', content: message.text})), model.apiModel, controller.signal);
      if (!controller.signal.aborted) commitMessages([...next, {id: `ai-${Date.now()}`, sender: 'ai', text: result.data.response, model: model.name}], model.id);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof ApiError ? cause.message : 'Couldn’t get a reply. Please try again.');
    } finally {
      if (!controller.signal.aborted) {request.current = null; setBusy(false);}
    }
  };

  const newChat = () => {
    if (busy) return;
    cancelVoice();
    activeId.current = `chat-${Date.now()}`;
    setMessages([]);
    setPrompt('');
    setError('');
    setVoiceError('');
    setPicker(null);
  };

  const useStarterPrompt = (text: string) => {
    setPrompt(text);
    input.current?.focus();
  };

  const selectedBrand = selected ? getModelBrand(selected.id, selected.provider, selected.name) : null;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <KeyboardAvoidingView style={{flex: 1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>

        {/* MINIMAL TOP NAVIGATION BAR (MATCHING WEB: HAMBURGER MENU ICON) */}
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Toggle history menu"
            onPress={() => setPicker(picker === 'history' ? null : 'history')}
            style={[styles.menuIconBtn, picker === 'history' && styles.menuIconBtnActive]}
          >
            <View style={styles.hamburgerLines}>
              <View style={[styles.hamburgerBar, picker === 'history' && styles.hamburgerBarActive]} />
              <View style={[styles.hamburgerBar, picker === 'history' && styles.hamburgerBarActive]} />
              <View style={[styles.hamburgerBar, picker === 'history' && styles.hamburgerBarActive]} />
            </View>
          </Pressable>

          {messages.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Start new chat"
              onPress={newChat}
              disabled={busy}
              style={styles.newChatHeaderBtn}
            >
              <VectorPlusIcon color="#6C5CE7" size={12} />
              <Text style={styles.newChatHeaderText}>New Chat</Text>
            </Pressable>
          )}
        </View>

        {/* MAIN CHAT STREAM */}
        <ScrollView
          ref={scroll}
          style={{flex: 1}}
          contentContainerStyle={[styles.content, !messages.length && styles.emptyContent]}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => messages.length && scroll.current?.scrollToEnd({animated: !reduceMotion})}
        >
          {!messages.length && !busy ? (
            <View style={styles.welcome}>
              <View style={styles.brandIconBox}>
                {selectedBrand ? (
                  <Image source={selectedBrand.icon} style={styles.brandIconImg} resizeMode="contain" />
                ) : (
                  <Icon name="sparkles" size={32} color="#6C5CE7" />
                )}
              </View>

              <Text style={styles.welcomeTitle}>How can I help you today?</Text>
              <Text style={styles.welcomeSubtitle}>
                Select a model below and start your conversation with {selected ? selected.name : 'AI Assistant'}.
              </Text>

              {/* 2x2 STARTER PROMPT CARDS (MATCHING WEB) */}
              <View style={styles.starterGrid}>
                {STARTER_PROMPTS.map((item) => (
                  <Pressable
                    key={item.label}
                    accessibilityRole="button"
                    onPress={() => useStarterPrompt(item.prompt)}
                    style={({pressed}) => [styles.promptCard, pressed && styles.promptCardPressed]}
                  >
                    <Text style={styles.promptEmoji}>{item.icon}</Text>
                    <Text style={styles.promptCardText} numberOfLines={2}>
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            <View style={styles.messagesWrapper}>
              {messages.map(message => (
                <View
                  key={message.id}
                  style={[
                    styles.messageRow,
                    message.sender === 'user' ? styles.userRow : styles.assistantRow,
                  ]}
                >
                  {message.sender === 'ai' && (
                    <View style={styles.aiAvatar}>
                      {selectedBrand ? (
                        <Image source={selectedBrand.icon} style={styles.aiAvatarImg} resizeMode="contain" />
                      ) : (
                        <Icon name="sparkles" size={16} color="#6C5CE7" />
                      )}
                    </View>
                  )}

                  <View style={message.sender === 'user' ? styles.userBubble : styles.aiBubble}>
                    {message.sender === 'ai' ? (
                      <>
                        <WorkshopMessage text={message.text} />
                        <View style={styles.bubbleFooter}>
                          <Pressable
                            onPress={() => copyToClipboard(message.text, 'AI response')}
                            style={styles.copyBtn}
                          >
                            <VectorCopyIcon color="#64748B" />
                            <Text style={styles.copyBtnText}>Copy</Text>
                          </Pressable>
                        </View>
                      </>
                    ) : (
                      <Text selectable style={styles.userText}>{message.text}</Text>
                    )}
                  </View>
                </View>
              ))}

              {busy && (
                <View style={[styles.messageRow, styles.assistantRow]}>
                  <View style={styles.aiAvatar}>
                    {selectedBrand ? (
                      <Image source={selectedBrand.icon} style={styles.aiAvatarImg} resizeMode="contain" />
                    ) : (
                      <Icon name="sparkles" size={16} color="#6C5CE7" />
                    )}
                  </View>
                  <View style={styles.aiBubble}>
                    <WorkshopThinking animate={screenActive && !reduceMotion} />
                  </View>
                </View>
              )}
            </View>
          )}

          {!!error && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
              <Pressable onPress={() => void send(true)}>
                <Text style={styles.retryText}>Retry</Text>
              </Pressable>
            </View>
          )}
          {!!voiceError && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{voiceError}</Text>
              <Pressable onPress={() => setVoiceError('')}>
                <Text style={styles.retryText}>Dismiss</Text>
              </Pressable>
            </View>
          )}
          {!!modelsError && !modelsLoading && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{modelsError}</Text>
              <Pressable onPress={() => void loadModels()}>
                <Text style={styles.retryText}>Reload</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>

        {/* BOTTOM INPUT CARD (MATCHING WEB) */}
        <View style={styles.inputContainer}>
          <View style={[styles.inputCard, inputFocused && styles.inputCardFocused]}>
            <TextInput
              ref={input}
              value={prompt}
              onChangeText={setPrompt}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              placeholder={`Ask ${selected ? selected.name : 'AI'} anything...`}
              placeholderTextColor="#94A3B8"
              multiline
              maxLength={8000}
              editable={voice === 'idle'}
              style={styles.textInput}
            />

            <View style={styles.inputControlsRow}>
              <View style={styles.controlsLeft}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setPicker('model')}
                  disabled={busy}
                  style={styles.modelSelectorPill}
                >
                  {selectedBrand && (
                    <Image source={selectedBrand.icon} style={styles.modelPillIcon} resizeMode="contain" />
                  )}
                  <Text style={styles.modelPillText} numberOfLines={1}>
                    {selected ? selected.name : 'Gemini'}
                  </Text>
                  <VectorChevronDown color="#475569" />
                </Pressable>
              </View>

              <View style={styles.controlsRight}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Voice input"
                  disabled={busy}
                  onPress={() => void toggleVoice()}
                  style={[styles.micBtn, voice !== 'idle' && styles.micBtnActive]}
                >
                  <VectorMicIcon color={voice !== 'idle' ? '#EF4444' : '#64748B'} />
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Send message"
                  disabled={busy || !prompt.trim() || !selected}
                  onPress={() => void send()}
                  style={[
                    styles.sendBtn,
                    (busy || !prompt.trim() || !selected) && styles.sendBtnDisabled,
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <VectorSendIcon color={!prompt.trim() || !selected ? '#94A3B8' : '#FFFFFF'} />
                  )}
                </Pressable>
              </View>
            </View>
          </View>

          <Text style={styles.disclaimer}>
            AI can make mistakes. Verify important information.
          </Text>
        </View>
      </KeyboardAvoidingView>

      {/* MODEL SELECTOR MODAL */}
      <Modal visible={picker === 'model'} transparent animationType="slide" onRequestClose={() => setPicker(null)}>
        <View style={styles.sheetOverlay}>
          <Pressable style={StyleSheet.absoluteFillObject} onPress={() => setPicker(null)} />
          <View style={[styles.sheet, {paddingBottom: Math.max(insets.bottom, 20)}]}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeaderRow}>
              <View>
                <Text style={styles.sheetTitle}>Select AI Model</Text>
                <Text style={styles.sheetSubtitle}>{models.length} models available</Text>
              </View>
              <Pressable onPress={() => setPicker(null)} style={styles.closeIconBtn}>
                <VectorCloseIcon color="#475569" />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" style={{maxHeight: 400}}>
              {models.map((modelItem) => {
                const isSelected = modelItem.id === selectedId;
                const brand = getModelBrand(modelItem.id, modelItem.provider, modelItem.name);
                return (
                  <Pressable
                    key={modelItem.id}
                    onPress={() => {
                      setSelectedId(modelItem.id);
                      setPicker(null);
                    }}
                    style={[styles.modelSheetRow, isSelected && styles.activeModelSheetRow]}
                  >
                    <Image source={brand.icon} style={styles.sheetModelIcon} resizeMode="contain" />
                    <View style={styles.sheetModelTextCol}>
                      <Text style={styles.sheetModelName}>{modelItem.name}</Text>
                      <Text style={styles.sheetModelProvider}>{modelItem.provider}</Text>
                    </View>
                    {isSelected && <Icon name="check" size={18} color="#6C5CE7" />}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* LEFT SIDEBAR HISTORY DRAWER (MATCHING WEB) */}
      <Modal visible={picker === 'history'} transparent animationType="fade" onRequestClose={() => setPicker(null)}>
        <View style={styles.drawerOverlay}>
          <View style={[styles.drawerPanel, {paddingTop: Math.max(insets.top, 14), paddingBottom: Math.max(insets.bottom, 16)}]}>
            <View style={styles.drawerHeader}>
              <Pressable onPress={newChat} style={styles.drawerNewBtn}>
                <VectorPlusIcon color="#FFFFFF" size={13} />
                <Text style={styles.drawerNewBtnText}>New Chat</Text>
              </Pressable>
              <Pressable onPress={() => setPicker(null)} style={styles.closeIconBtn}>
                <VectorCloseIcon color="#475569" />
              </Pressable>
            </View>

            <ScrollView style={styles.drawerScroll} keyboardShouldPersistTaps="handled">
              <Text style={styles.drawerSectionTitle}>RECENT CONVERSATIONS</Text>
              {!conversations.length ? (
                <Text style={styles.emptyHistoryText}>No recent chats</Text>
              ) : (
                conversations.map(conversation => {
                  const isActive = activeId.current === conversation.id && messages.length > 0;
                  return (
                    <View
                      key={conversation.id}
                      style={[styles.historyItem, isActive && styles.historyItemActive]}
                    >
                      <Pressable
                        onPress={() => {
                          activeId.current = conversation.id;
                          setMessages(conversation.messages);
                          if (conversation.modelId && models.some(m => m.id === conversation.modelId)) {
                            setSelectedId(conversation.modelId);
                          }
                          setPrompt('');
                          setPicker(null);
                        }}
                        style={styles.historySelectBtn}
                      >
                        <Text numberOfLines={1} style={styles.historyItemTitle}>
                          {conversation.title}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityLabel="Delete conversation"
                        onPress={() => deleteConversation(conversation.id)}
                        style={styles.historyDeleteBtn}
                      >
                        <VectorCloseIcon color="#94A3B8" size={11} />
                      </Pressable>
                    </View>
                  );
                })
              )}
            </ScrollView>
          </View>
          <Pressable style={styles.drawerBackdrop} onPress={() => setPicker(null)} />
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  menuIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuIconBtnActive: {
    backgroundColor: '#F1F5F9',
  },
  hamburgerLines: {
    width: 18,
    gap: 4,
  },
  hamburgerBar: {
    height: 2,
    borderRadius: 1,
    backgroundColor: '#475569',
  },
  hamburgerBarActive: {
    backgroundColor: '#6C5CE7',
  },
  newChatHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#E9E5FF',
  },
  newChatHeaderText: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#6C5CE7',
  },
  content: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    paddingBottom: 20,
  },
  emptyContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  welcome: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  brandIconBox: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
    shadowColor: '#0F172A',
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  brandIconImg: {
    width: 34,
    height: 34,
  },
  welcomeTitle: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 23,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: -0.3,
    marginBottom: 8,
  },
  welcomeSubtitle: {
    fontFamily: FONT_FAMILY,
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    paddingHorizontal: 16,
    lineHeight: 20,
    marginBottom: 24,
  },
  starterGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    width: '100%',
  },
  promptCard: {
    width: '48.3%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 13,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  promptCardPressed: {
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
  },
  promptEmoji: {
    fontSize: 16,
  },
  promptCardText: {
    flex: 1,
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    lineHeight: 17,
  },
  messagesWrapper: {
    gap: 18,
  },
  messageRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
  },
  userRow: {
    justifyContent: 'flex-end',
  },
  assistantRow: {
    justifyContent: 'flex-start',
    alignItems: 'flex-start',
  },
  aiAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  aiAvatarImg: {
    width: 20,
    height: 20,
  },
  userBubble: {
    backgroundColor: '#6C5CE7',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
    borderBottomRightRadius: 5,
    maxWidth: '82%',
  },
  userText: {
    fontFamily: FONT_FAMILY,
    fontSize: 15,
    lineHeight: 22,
    color: '#FFFFFF',
  },
  aiBubble: {
    flex: 1,
    maxWidth: '84%',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 20,
    borderBottomLeftRadius: 5,
  },
  bubbleFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#EDF2F7',
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  copyBtnText: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  errorBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  errorText: {
    fontSize: 13,
    color: '#DC2626',
    flex: 1,
  },
  retryText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#DC2626',
  },
  inputContainer: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
  },
  inputCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
    shadowColor: '#0F172A',
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 3,
  },
  inputCardFocused: {
    borderColor: '#6C5CE7',
    shadowColor: '#6C5CE7',
    shadowOpacity: 0.12,
  },
  textInput: {
    fontFamily: FONT_FAMILY,
    fontSize: 15,
    lineHeight: 21,
    color: '#0F172A',
    minHeight: 40,
    maxHeight: 110,
    padding: 0,
    textAlignVertical: 'top',
  },
  inputControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  controlsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  controlsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modelSelectorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    maxWidth: 210,
  },
  modelPillIcon: {
    width: 18,
    height: 18,
    borderRadius: 4,
  },
  modelPillText: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 12.5,
    fontWeight: '600',
    color: '#1E293B',
    flexShrink: 1,
  },
  micBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micBtnActive: {
    backgroundColor: '#FEE2E2',
  },
  sendBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#6C5CE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: '#E2E8F0',
  },
  disclaimer: {
    marginTop: 6,
    fontSize: 11,
    color: '#94A3B8',
    textAlign: 'center',
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '72%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: 10,
  },
  sheetTitle: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  sheetSubtitle: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 2,
  },
  closeIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modelSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 4,
    gap: 12,
  },
  activeModelSheetRow: {
    backgroundColor: '#F1F5F9',
  },
  sheetModelIcon: {
    width: 24,
    height: 24,
    borderRadius: 6,
  },
  sheetModelTextCol: {
    flex: 1,
  },
  sheetModelName: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  sheetModelProvider: {
    fontSize: 11.5,
    color: '#64748B',
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
  },
  drawerPanel: {
    width: 280,
    backgroundColor: '#FFFFFF',
    borderRightWidth: 1,
    borderRightColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: {width: 4, height: 0},
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 8,
  },
  drawerBackdrop: {
    flex: 1,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  drawerNewBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#6C5CE7',
  },
  drawerNewBtnText: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  drawerScroll: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 14,
  },
  drawerSectionTitle: {
    paddingHorizontal: 8,
    paddingBottom: 8,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: '#94A3B8',
  },
  emptyHistoryText: {
    fontSize: 13,
    color: '#94A3B8',
    paddingVertical: 16,
    textAlign: 'center',
  },
  historyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    marginBottom: 4,
  },
  historyItemActive: {
    backgroundColor: '#F1F5F9',
  },
  historySelectBtn: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  historyItemTitle: {
    fontFamily: FONT_FAMILY_MEDIUM,
    fontSize: 13.5,
    fontWeight: '500',
    color: '#334155',
  },
  historyDeleteBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
});
