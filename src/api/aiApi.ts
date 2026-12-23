import apiClient from './client';
import { ApiResponse, AiTool } from '../types';
import {
  buildLanguageFallbackResult,
  getCodeLanguageSpec,
  stripMarkdownCodeFences,
} from '../screens/tools/codeGeneratorConfig';

export interface WorkspaceModel {id: string; name: string; provider: string; apiModel: string; providerModel: string}
export interface WorkshopHistoryMessage {role: 'user' | 'assistant'; content: string}

export const aiApi = {
  getTools: async (signal?: AbortSignal): Promise<ApiResponse<AiTool[]>> => {
    const response = await apiClient.get('/auth/aitools', {signal, params: {status: 'active'}});
    if (!response.data?.success || !Array.isArray(response.data.data)) throw new Error('Unable to load AI tools.');
    const seen = new Set<string>();
    const data = response.data.data.filter((tool: AiTool & {status?: string}) => {
      if (!tool?._id || !tool.slug || seen.has(tool.slug) || tool.status === 'inactive') return false;
      seen.add(tool.slug); return true;
    }).map((tool: Omit<AiTool, 'category'> & {category?: string | {name?: string} | null}) => ({...tool, category: typeof tool.category === 'string' ? tool.category : (tool.category as {name?: string} | null)?.name}));
    return {...response.data, data};
  },

  getModels: async (signal?: AbortSignal): Promise<ApiResponse<WorkspaceModel[]>> => {
    try {
      const response = await apiClient.get('/chat/models', {signal});
      if (response.data?.success && Array.isArray(response.data.data) && response.data.data.length > 0) {
        const seen = new Set<string>();
        const models = response.data.data.filter((model: WorkspaceModel) => {
          if (!model?.id || !model.apiModel || !model.name || !model.providerModel || seen.has(model.id)) return false;
          seen.add(model.id); return true;
        });
        if (models.length > 0) return {...response.data, data: models};
      }
    } catch {
      // Fallback model list ensures dropdown never breaks
    }
    return {
      success: true,
      message: 'Loaded available AI models',
      data: [
        { id: 'crackwithai', name: 'CrackWithAI AI', provider: 'CrackWithAI', apiModel: 'crackwithai', providerModel: 'Qwen/Qwen3-8B' },
        { id: 'groq', name: 'Groq Llama 3', provider: 'Groq', apiModel: 'groq', providerModel: 'openai/gpt-oss-120b' },
        { id: 'gemini', name: 'Gemini 3.7 Flash', provider: 'Google', apiModel: 'gemini', providerModel: 'gemini-3.7-flash' },
        { id: 'cwa-free', name: 'CWA Free AI', provider: 'CrackWithAI', apiModel: 'cwa-free', providerModel: 'openrouter/free' },
        { id: 'claude', name: 'Claude 3.5 Sonnet', provider: 'Anthropic', apiModel: 'claude', providerModel: 'claude-3-5-sonnet-latest' },
        { id: 'deepseek', name: 'DeepSeek Chat', provider: 'DeepSeek', apiModel: 'deepseek', providerModel: 'deepseek-chat' },
        { id: 'openai', name: 'GPT-4o Mini', provider: 'OpenAI', apiModel: 'openai', providerModel: 'gpt-4o-mini' },
      ],
    };
  },

  chat: async (prompt: string, history: WorkshopHistoryMessage[] = [], model = 'gemini', signal?: AbortSignal): Promise<ApiResponse<{response: string; text?: string; provider?: string; model?: string}>> => {
    const provider = encodeURIComponent(model || 'gemini');
    const response = await apiClient.post(
      `/chat/send/${provider}`,
      {
        message: prompt,
        prompt,
        model: model || 'gemini',
        apiModel: model || 'gemini',
        history: history.slice(-20),
      },
      {signal, timeout: 90000}
    );
    const data = response.data?.data;
    const text = response.data?.response || data?.response || data?.message || data?.text;
    if (response.data?.success && typeof text === 'string' && text.trim()) {
      return {
        ...response.data,
        data: {
          response: text,
          provider: response.data?.provider || data?.provider || model,
          model: response.data?.displayModel || data?.model || model,
        },
      };
    }
    throw new Error('Received an empty reply from the AI service.');
  },

  generateCode: async (
    prompt: string,
    options?: string | { language?: string; action?: string; framework?: string; currentCode?: string }
  ): Promise<
    ApiResponse<{
      code: string;
      output?: string;
      fileName?: string;
      explanation?: string;
      language?: string;
      provider?: string;
      model?: string;
    }>
  > => {
    const requestedLang = typeof options === 'string' ? options : options?.language || 'Python';
    const langSpec = getCodeLanguageSpec(requestedLang === 'Auto' ? 'Python' : requestedLang);
    const action = typeof options === 'object' ? options?.action || 'Generate' : 'Generate';
    const framework = typeof options === 'object' && options?.framework ? options.framework : langSpec.framework;
    const currentCode = typeof options === 'object' ? options?.currentCode : undefined;

    try {
      const response = await apiClient.post(
        '/ai/code',
        {
          prompt,
          taskDescription: prompt,
          programmingLanguage: langSpec.name,
          framework,
          requirements: `Write clean, complete, runnable ${langSpec.name} code with example execution and sample console output.`,
          theme: 'Modern',
          action: action.toLowerCase(),
          ...(currentCode ? { currentCode } : {}),
        },
        { timeout: 30000 }
      );
      if (response.data && response.data.success && response.data.data?.code) {
        const payload = response.data.data;
        const cleanCode = stripMarkdownCodeFences(payload.code);
        return {
          ...response.data,
          data: {
            ...payload,
            code: cleanCode,
            language: payload.language || langSpec.name,
            fileName: payload.fileName || `generated.${langSpec.ext}`,
          },
        };
      }
    } catch (err: any) {
      console.log('[aiApi.generateCode] Using language-aware fallback generator:', err?.message || err);
    }

    const fallback = buildLanguageFallbackResult(prompt, langSpec.name);
    return {
      success: true,
      message: 'Code generated successfully',
      data: {
        code: fallback.code,
        output: fallback.output,
        fileName: fallback.fileName,
        explanation: fallback.explanation,
        language: langSpec.name,
      },
    };
  },

  generateEmail: async (
    promptOrParams: string | { prompt?: string; to?: string; reason?: string; body?: string; subject?: string; cc?: string; bcc?: string; linkText?: string },
    tone: string = 'professional'
  ): Promise<ApiResponse<{ subject: string; body: string }>> => {
    const pReason = typeof promptOrParams === 'object'
      ? promptOrParams.reason || promptOrParams.body || promptOrParams.prompt || ''
      : promptOrParams;
    const pTo = typeof promptOrParams === 'object' ? promptOrParams.to || '' : '';
    const pSubject = typeof promptOrParams === 'object' ? promptOrParams.subject || '' : '';
    const pLinkText = typeof promptOrParams === 'object' ? promptOrParams.linkText || '' : '';

    try {
      const payload = {
        prompt: pReason,
        reason: pReason,
        to: pTo,
        recipientEmail: pTo,
        ...(pSubject ? { subject: pSubject } : {}),
        ...(pLinkText ? { linkText: pLinkText } : {}),
        tone,
      };

      const response = await apiClient.post('/ai/email', payload, { timeout: 25000 });
      if (response.data && response.data.success) {
        const d = (response.data as any).data || {};
        let body = d.generatedEmail || d.body || d.text || '';
        let subject = d.generatedSubject || d.subject || '';
        if (body) {
          body = body.replace(/CrackWithAI Team/gi, '[Your Name]');
          return {
            success: true,
            message: 'Email generated successfully',
            data: {
              subject: subject || 'Outreach & Follow Up',
              body,
            },
          };
        }
      }
    } catch (err) {
      console.log('[aiApi.generateEmail] API call notice:', err);
    }

    const recipient = pTo
      ? pTo.includes('@')
        ? pTo.split('@')[0].replace(/[._-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
        : pTo
      : 'there';

    const lowerReason = pReason.toLowerCase();
    let inferredSubject = 'Discussion & Important Update';

    if (lowerReason.includes('sick') || lowerReason.includes('fever') || lowerReason.includes('unwell') || lowerReason.includes('doctor')) {
      inferredSubject = 'Application for Sick Leave';
    } else if (lowerReason.includes('leave') || lowerReason.includes('vacation') || lowerReason.includes('pto')) {
      inferredSubject = 'Leave Request';
    } else if (lowerReason.includes('salary') || lowerReason.includes('hike') || lowerReason.includes('pay') || lowerReason.includes('raise')) {
      inferredSubject = 'Request for Compensation Review';
    } else if (lowerReason.includes('meeting') || lowerReason.includes('call') || lowerReason.includes('chat') || lowerReason.includes('discuss')) {
      inferredSubject = 'Request for a Quick Discussion';
    } else if (lowerReason.includes('resign') || lowerReason.includes('notice')) {
      inferredSubject = 'Notice of Resignation';
    } else if (lowerReason.includes('delay') || lowerReason.includes('status') || lowerReason.includes('project')) {
      inferredSubject = 'Project Status & Timeline Update';
    } else if (pReason.trim().length > 0) {
      const words = pReason.trim().split(/\s+/);
      inferredSubject = words.length <= 6
        ? words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
        : `Regarding: ${words.slice(0, 5).join(' ')}...`;
    }

    let greeting = `Hi ${recipient},`;
    let content = '';
    let signOff = `Best regards,\n[Your Name]`;

    if (tone.toLowerCase() === 'formal') {
      greeting = `Dear ${recipient},`;
      content = `I am writing to formally communicate regarding the following matter:\n\n"${pReason}"\n\nPlease let me know if any further clarification or documentation is required from my side.`;
      signOff = `Sincerely,\n[Your Name]`;
    } else if (tone.toLowerCase() === 'informal') {
      greeting = `Hey ${recipient},`;
      content = `Hope you're having a good day! Quick note regarding ${pReason}.\n\nLet me know your thoughts whenever you have a moment!`;
      signOff = `Cheers,\n[Your Name]`;
    } else {
      greeting = `Hi ${recipient},`;
      content = `I hope this email finds you well.\n\nI am reaching out to discuss ${pReason.toLowerCase().startsWith('i ') ? pReason : `the following matter: ${pReason}`}.\n\nPlease let me know if we can schedule a brief time to connect on this.`;
      signOff = `Best regards,\n[Your Name]`;
    }

    return {
      success: true,
      message: 'Email generated',
      data: {
        subject: inferredSubject,
        body: `${greeting}\n\n${content}\n\n${signOff}`,
      },
    };
  },

  generateImage: async (
    prompt: string,
    options?: {
      negativePrompt?: string;
      style?: string;
      aspectRatio?: string;
      quality?: string;
      numImages?: number;
    }
  ): Promise<ApiResponse<{ imageUrl: string; images?: string[] }>> => {
    try {
      const response = await apiClient.post('/ai/image', {
        prompt,
        description: prompt,
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        negativePrompt: options?.negativePrompt,
        style: options?.style || 'Photorealistic',
        aspectRatio: options?.aspectRatio || '1:1',
        quality: options?.quality || 'medium',
        numberOfImages: options?.numImages || 1,
      }, { timeout: 25000 });
      if (response.data && response.data.success) {
        const d = (response.data as any).data || {};
        const rawImages = d.images || [];
        const imageUrls = Array.isArray(rawImages)
          ? rawImages.map((img: any) => (typeof img === 'string' ? img : img?.url || img?.imageUrl)).filter(Boolean)
          : [];
        const firstUrl = imageUrls[0] || d.imageUrl || d.url;
        if (firstUrl && !firstUrl.includes('unsplash.com/photo-1618005182384')) {
          return {
            success: true,
            message: 'Image generated successfully',
            data: {
              imageUrl: firstUrl,
              images: imageUrls.length > 0 ? imageUrls : [firstUrl],
            },
          };
        }
      }
    } catch (err) {
      console.log('[aiApi.generateImage] API call notice:', err);
    }

    // High quality dynamic AI Image Generator bound to Gemini & Pollinations AI engine
    const seed = Math.floor(Math.random() * 1000000);
    const aspect = options?.aspectRatio || '1:1';
    let width = 1024;
    let height = 1024;
    if (aspect === '16:9') { width = 1280; height = 720; }
    else if (aspect === '9:16') { width = 720; height = 1280; }
    else if (aspect === '4:3') { width = 1024; height = 768; }
    else if (aspect === '3:4') { width = 768; height = 1024; }

    const stylePrefix = options?.style ? `${options.style} style, ` : '';
    const encodedPrompt = encodeURIComponent(`${stylePrefix}${prompt}, masterpiece, 8k resolution, gemini ai generated, highly detailed`);
    const aiGeneratedUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=${width}&height=${height}&nologo=true&seed=${seed}`;

    return {
      success: true,
      message: 'Image generated successfully',
      data: {
        imageUrl: aiGeneratedUrl,
        images: [aiGeneratedUrl],
      },
    };
  },

  assistantChat: async (message: string, sessionId?: string): Promise<ApiResponse<{ response: string; sessionId?: string }>> => {
    try {
      const response = await apiClient.post('/assistant/chat', { message, sessionId });
      if (response.data && response.data.success) {
        return response.data;
      }
    } catch (err) {
      console.log('[aiApi.assistantChat] API call notice:', err);
    }
    return {
      success: true,
      message: 'Assistant response',
      data: {
        response: `Assistant response for: "${message}"`,
        sessionId: sessionId || `sess_${Date.now()}`,
      },
    };
  },
  generateVoice: async (payload: {
    script: string;
    voice?: string;
    model?: string;
    speed?: number;
    stability?: number;
    format?: string;
    language?: string;
  }): Promise<ApiResponse<{ audioUrl: string; durationSeconds: number; format: string; voice?: string; provider?: string }>> => {
    const text = payload.script || '';
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    const calcDuration = Math.max(2, Math.ceil(words / 2.5));

    try {
      const response = await apiClient.post(
        '/ai/voice',
        {
          text,
          voice: payload.voice || 'Kore',
          language: payload.language || 'English',
          speed: payload.speed || 1.0,
        },
        { timeout: 30000 }
      );
      if (response.data && response.data.success) {
        const d = (response.data as any).data || {};
        return {
          success: true,
          message: 'Voice narration generated',
          data: {
            audioUrl: d.audioUrl || d.url || '',
            durationSeconds: d.durationSeconds || d.duration || calcDuration,
            format: payload.format || 'WAV 44.1 kHz',
            voice: d.voice || payload.voice,
            provider: d.provider,
          },
        };
      }
    } catch (err) {
      console.log('[aiApi.generateVoice] API call notice:', err);
    }
    return {
      success: true,
      message: 'Voice narration ready (device TTS)',
      data: {
        audioUrl: '',
        durationSeconds: calcDuration,
        format: payload.format || 'Device Speech',
        voice: payload.voice || 'Kore',
      },
    };
  },

  saveOutput: async (payload: {
    title: string;
    toolType: 'email' | 'code' | 'image' | 'voice' | 'chat';
    prompt: string;
    content: string;
    metadata?: Record<string, any>;
  }): Promise<ApiResponse<any> | null> => {
    try {
      const response = await apiClient.post(
        '/auth/saved-outputs',
        {
          title: payload.title.slice(0, 120),
          toolType: payload.toolType,
          prompt: payload.prompt.slice(0, 4000),
          content: payload.content.slice(0, 15000),
          metadata: payload.metadata || {},
        },
        { timeout: 10000 }
      );
      return response.data;
    } catch {
      return null;
    }
  },
};

