import { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ImagePlus,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Square,
  Volume2,
  X,
  Paperclip,
  AlertCircle,
} from 'lucide-react';
import type { ChatMessage } from '../types';
import { postAiJson } from '../lib/apiClient';

interface DoubtAssistantProps {
  careerContext: string;
  examContext: string;
}

interface AttachedFile {
  name: string;
  mimeType: string;
  base64: string;
  previewUrl?: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function DoubtAssistant({ careerContext, examContext }: DoubtAssistantProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hi! Ask me any study doubt, upload a photo or PDF of a question, or tap the microphone to speak. I will explain it step by step.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<AttachedFile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastPayload, setLastPayload] = useState<{ text: string; file: AttachedFile | null } | null>(null);

  // Voice recording (STT)
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Speech playback (TTS)
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const audioElemRef = useRef<HTMLAudioElement | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open]);

  useEffect(() => {
    return () => {
      if (audioElemRef.current) {
        audioElemRef.current.pause();
      }
      window.speechSynthesis?.cancel();
    };
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setError('Please choose an image or PDF under 8 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.split(',')[1] || '';
      setAttachment({
        name: file.name,
        mimeType: file.type || 'image/png',
        base64,
        previewUrl: file.type.startsWith('image/') ? result : undefined,
      });
      setError(null);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSend = async (retryText?: string, retryFile?: AttachedFile | null) => {
    const msgText = (retryText !== undefined ? retryText : input).trim();
    const attached = retryFile !== undefined ? retryFile : attachment;
    if (!msgText && !attached) return;

    setError(null);
    if (retryText === undefined) {
      const userMsg: ChatMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        text: msgText || `Uploaded: ${attached?.name}`,
        attachmentName: attached?.name,
        attachmentPreview: attached?.previewUrl,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, userMsg]);
      setInput('');
      setAttachment(null);
    }

    setLastPayload({ text: msgText, file: attached });
    setLoading(true);

    try {
      const historyForApi = messages
        .filter((m) => m.id !== 'welcome')
        .slice(-8)
        .map((m) => ({ role: m.role, text: m.text }));

      const data = await postAiJson<{ reply: string }>('/api/ai/doubt-assistant', {
        message: msgText,
        careerContext,
        examContext,
        history: historyForApi,
        fileData: attached
          ? { base64: attached.base64, mimeType: attached.mimeType }
          : undefined,
      });

      const assistantMsg: ChatMessage = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text: data.reply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      setLastPayload(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to answer right now.');
    } finally {
      setLoading(false);
    }
  };

  const toggleVoiceInput = async () => {
    if (listening) {
      recognitionRef.current?.stop();
      mediaRecorderRef.current?.stop();
      setListening(false);
      return;
    }

    setError(null);

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.lang = 'en-IN';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        rec.onresult = (event) => {
          const transcript = event.results[0]?.[0]?.transcript || '';
          if (transcript) {
            setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
          }
        };
        rec.onerror = () => {
          setListening(false);
        };
        rec.onend = () => {
          setListening(false);
        };
        recognitionRef.current = rec;
        rec.start();
        setListening(true);
        return;
      } catch {
        // Fall through to MediaRecorder + Gemini Transcribe
      }
    }

    // Fallback: record audio and transcribe via /api/ai/transcribe
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 200) return;

        setTranscribing(true);
        try {
          const reader = new FileReader();
          reader.onload = async () => {
            const dataUrl = String(reader.result || '');
            const base64 = dataUrl.split(',')[1] || '';
            const data = await postAiJson<{ text?: string }>('/api/ai/transcribe', {
              audioBase64: base64,
              mimeType: blob.type || 'audio/webm',
            });
            if (data.text) {
              const spoken = data.text;
              setInput((prev) => (prev ? `${prev} ${spoken}` : spoken));
            }
            setTranscribing(false);
          };
          reader.readAsDataURL(blob);
        } catch (err) {
          setTranscribing(false);
          setError(err instanceof Error ? err.message : 'Voice transcription failed.');
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setListening(true);
    } catch {
      setError('Microphone permission is required for voice questions.');
    }
  };

  const stopSpeaking = () => {
    if (audioElemRef.current) {
      audioElemRef.current.pause();
      audioElemRef.current = null;
    }
    window.speechSynthesis?.cancel();
    setSpeakingId(null);
  };

  const handleListen = async (msg: ChatMessage) => {
    if (speakingId === msg.id) {
      stopSpeaking();
      return;
    }

    stopSpeaking();
    setLoadingTtsId(msg.id);
    try {
      const data = await postAiJson<{ audioBase64?: string; mimeType?: string }>('/api/ai/tts', {
        text: msg.text,
      });
      if (!data.audioBase64) {
        throw new Error('TTS unavailable');
      }

      const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
      audioElemRef.current = audio;
      setSpeakingId(msg.id);
      audio.onended = () => setSpeakingId(null);
      audio.onerror = () => setSpeakingId(null);
      await audio.play();
    } catch {
      // Browser speechSynthesis fallback
      if (window.speechSynthesis) {
        const clean = msg.text.replace(/[#*_`]/g, ' ');
        const utter = new SpeechSynthesisUtterance(clean);
        utter.onend = () => setSpeakingId(null);
        setSpeakingId(msg.id);
        window.speechSynthesis.speak(utter);
      } else {
        setError('Audio playback is unavailable in this browser.');
      }
    } finally {
      setLoadingTtsId(null);
    }
  };

  return (
    <>
      {/* Floating Launcher Button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 px-4 py-3 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-lg transition-transform hover:scale-[1.02] cursor-pointer print:hidden"
        >
          <MessageSquare className="w-4 h-4" />
          <span>Ask Doubt</span>
        </button>
      )}

      {/* Slide-Over Assistant Drawer */}
      {open && (
        <aside
          aria-label="Doubt Assistant"
          className="fixed bottom-0 right-0 top-0 sm:top-auto sm:bottom-5 sm:right-5 z-50 w-full sm:w-[420px] sm:h-[620px] sm:max-h-[85vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden print:hidden"
        >
          {/* Drawer Header */}
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950">
            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm text-slate-900 dark:text-slate-100">
                Doubt Assistant
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Studying: {careerContext || 'General'} · {examContext || 'All Exams'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close doubt assistant"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Messages Feed */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-4 py-3 text-sm ${
                      isUser
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {msg.attachmentPreview && (
                      <img
                        src={msg.attachmentPreview}
                        alt={msg.attachmentName || 'Uploaded question'}
                        className="rounded-lg max-h-40 mb-2 object-contain bg-white"
                      />
                    )}
                    {msg.attachmentName && !msg.attachmentPreview && (
                      <p className="text-xs underline mb-1.5 flex items-center gap-1">
                        <Paperclip className="w-3 h-3" />
                        {msg.attachmentName}
                      </p>
                    )}

                    {isUser ? (
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                    ) : (
                      <div className="prose-notes text-sm">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.text}</ReactMarkdown>
                      </div>
                    )}
                  </div>

                  {!isUser && (
                    <div className="mt-1 flex items-center gap-3 px-1">
                      <button
                        type="button"
                        onClick={() => void handleListen(msg)}
                        disabled={loadingTtsId === msg.id}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                      >
                        {loadingTtsId === msg.id ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Preparing audio...</span>
                          </>
                        ) : speakingId === msg.id ? (
                          <>
                            <Square className="w-3 h-3 fill-current" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>Listen</span>
                          </>
                        )}
                      </button>
                      <span className="text-[11px] text-slate-400">{msg.timestamp}</span>
                    </div>
                  )}
                </div>
              );
            })}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>Thinking step by step...</span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {error}
                </span>
                {lastPayload && (
                  <button
                    type="button"
                    onClick={() => void handleSend(lastPayload.text, lastPayload.file)}
                    className="font-semibold underline cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Composer */}
          <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
            {attachment && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-xs text-indigo-700 dark:text-indigo-300">
                <span className="truncate flex items-center gap-1.5">
                  <Paperclip className="w-3.5 h-3.5 shrink-0" />
                  {attachment.name}
                </span>
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  className="hover:text-red-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="flex items-center gap-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,application/pdf"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Upload photo or PDF"
                aria-label="Upload photo or file"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <ImagePlus className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => void toggleVoiceInput()}
                disabled={transcribing}
                title={listening ? 'Stop voice input' : 'Ask by voice'}
                aria-label="Ask by voice"
                className={`p-2 rounded-lg border cursor-pointer shrink-0 ${
                  listening
                    ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {transcribing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : listening ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>

              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={listening ? 'Listening...' : 'Type your doubt...'}
                className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />

              <button
                type="submit"
                disabled={loading || (!input.trim() && !attachment)}
                aria-label="Send doubt"
                className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </aside>
      )}
    </>
  );
}
