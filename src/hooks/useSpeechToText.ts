import { useState, useEffect, useRef, useCallback } from 'react';
import { Alert } from 'react-native';
import { speechRecognition, SpeechResult } from '../services/speechRecognition';

export interface UseSpeechToTextOptions {
  onTextReceived: (fullText: string) => void;
  getCurrentText: () => string;
  locale?: string;
}

export function useSpeechToText({ onTextReceived, getCurrentText, locale = 'en-US' }: UseSpeechToTextOptions) {
  const [isListening, setIsListening] = useState(false);
  const baseTextRef = useRef('');
  const latestRecognizedRef = useRef('');
  const acceptingResultsRef = useRef(false);

  const onTextReceivedRef = useRef(onTextReceived);
  const getCurrentTextRef = useRef(getCurrentText);
  onTextReceivedRef.current = onTextReceived;
  getCurrentTextRef.current = getCurrentText;

  useEffect(() => {
    const sub = speechRecognition.subscribe((event: SpeechResult) => {
      if (!acceptingResultsRef.current) return;

      const spoken = String(event.text || '').trim();
      if (spoken) {
        latestRecognizedRef.current = spoken;
        const base = baseTextRef.current.trim();
        const combined = base ? `${base} ${spoken}` : spoken;
        onTextReceivedRef.current(combined);
      }

      if (event.error && !latestRecognizedRef.current && event.code !== 'ERROR_7' && event.code !== 'ERROR_6') {
        Alert.alert('Voice Input', event.error);
      }

      if (event.final || event.error) {
        acceptingResultsRef.current = false;
        setIsListening(false);
      }
    });

    return () => {
      sub.remove();
      if (acceptingResultsRef.current) {
        acceptingResultsRef.current = false;
        speechRecognition.stop();
      }
    };
  }, []);

  const toggleListening = useCallback(async () => {
    if (isListening) {
      // Stop recognition gracefully while continuing to accept the incoming final result.
      speechRecognition.stop();
      setIsListening(false);
      setTimeout(() => {
        acceptingResultsRef.current = false;
      }, 1500);
      return;
    }

    baseTextRef.current = getCurrentTextRef.current() || '';
    latestRecognizedRef.current = '';
    acceptingResultsRef.current = true;

    const started = await speechRecognition.start(locale);
    if (started) {
      setIsListening(true);
    } else {
      acceptingResultsRef.current = false;
      setIsListening(false);
    }
  }, [isListening, locale]);

  const stopListening = useCallback(() => {
    if (isListening || acceptingResultsRef.current) {
      speechRecognition.stop();
      setIsListening(false);
      setTimeout(() => {
        acceptingResultsRef.current = false;
      }, 800);
    }
  }, [isListening]);

  return {
    isListening,
    toggleListening,
    stopListening,
  };
}
