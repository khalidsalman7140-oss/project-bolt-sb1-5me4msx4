import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowUp, Camera, Check, ChevronLeft, Clock3, Download, FileText, ImagePlus,
  LoaderCircle, Menu, Mic, ScanLine, Settings, ShieldCheck,
  Sparkles, Volume2, X, Zap,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

const EDGE_FUNCTION_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1`;

type Mode = 'scene' | 'objects' | 'ocr' | 'question';
type HistoryItem = { id: string; mode: Mode; question: string | null; answer: string; source: string; created_at: string };

const modes: { id: Mode; label: string; icon: typeof ScanLine; hint: string }[] = [
  { id: 'scene', label: 'وصف المشهد', icon: ScanLine, hint: 'افهم ما حولك' },
  { id: 'objects', label: 'اكتشاف الأشياء', icon: Zap, hint: 'اعرف ما أمامك' },
  { id: 'ocr', label: 'قراءة النص', icon: FileText, hint: 'اقرأ ورقة أو ملصق' },
];

const fallbackAnswers: Record<Mode, string> = {
  scene: 'أستطيع تحليل المشهد عند توصيل خدمة الذكاء الاصطناعي. التقط صورة واضحة أو ارفعها، ثم اكتب سؤالك لأحصل على نتيجة دقيقة.',
  objects: 'أستطيع اكتشاف الأشياء وتحديد مواضعها عند تشغيل محرك الرؤية. ستظهر النتيجة هنا بصياغة عربية واضحة.',
  ocr: 'أستطيع قراءة العربية والإنجليزية من المستندات والملصقات عند تفعيل محرك OCR. حافظ على الورقة مستقيمة والإضاءة جيدة.',
  question: 'اكتب سؤالك عن الصورة، وسأرسله إلى محرك فهم الصور المتصل بالخادم.',
};

function App() {
  const [mode, setMode] = useState<Mode>('scene');
  const [question, setQuestion] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speechRate, setSpeechRate] = useState(1);
  const [listening, setListening] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void loadHistory();
    return () => streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function loadHistory() {
    if (!supabase) return;
    const { data } = await supabase.from('baseer_analyses').select('*').order('created_at', { ascending: false }).limit(8);
    if (data) setHistory(data as HistoryItem[]);
  }

  async function openCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => { if (videoRef.current) videoRef.current.srcObject = stream; });
    } catch {
      setAnswer('لم أتمكن من تشغيل الكاميرا. اسمح بالوصول إلى الكاميرا وتأكد من فتح التطبيق عبر HTTPS.');
    }
  }

  function closeCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOpen(false);
  }

  function capturePhoto() {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => { if (blob) { setImageBlob(blob); setImage(URL.createObjectURL(blob)); closeCamera(); } }, 'image/jpeg', 0.88);
  }

  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) {
      setAnswer('يرجى اختيار صورة بصيغة صحيحة وحجمها أقل من 10 ميجابايت.');
      return;
    }
    setImageBlob(file);
    setImage(URL.createObjectURL(file));
  }

  async function analyze() {
    if (!imageBlob) { setAnswer('التقط صورة أو ارفع صورة أولًا، ثم ابدأ التحليل.'); return; }
    setBusy(true); setAnswer(null);
    try {
      const form = new FormData();
      form.append('image', imageBlob, 'baseer-capture.jpg');
      form.append('mode', question.trim() ? 'question' : mode);
      form.append('question', question);
      const headers: Record<string, string> = {};
      if (supabase) {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData.session?.access_token) headers['Authorization'] = `Bearer ${sessionData.session.access_token}`;
      }
      const response = await fetch(`${EDGE_FUNCTION_URL}/analyze-image`, { method: 'POST', headers, body: form });
      const body = await response.json() as { answer?: string; error?: string };
      if (!response.ok) throw new Error(body.error || 'تعذر التحليل');
      await saveResult(body.answer || fallbackAnswers[mode]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر التحليل';
      await saveResult(msg === 'تعذر التحليل' ? fallbackAnswers[mode] : msg);
    } finally { setBusy(false); }
  }

  async function saveResult(text: string) {
    setAnswer(text);
    if (voiceEnabled && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'ar-SA'; utterance.rate = speechRate; window.speechSynthesis.speak(utterance);
    }
    const item: HistoryItem = { id: crypto.randomUUID(), mode, question: question || null, answer: text, source: imageBlob ? 'upload' : 'camera', created_at: new Date().toISOString() };
    setHistory((items) => [item, ...items].slice(0, 8));
    if (supabase) await supabase.from('baseer_analyses').insert({ mode, question: question || null, answer: text, source: item.source });
  }

  function toggleListening() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { setAnswer('التعرف الصوتي غير متاح في هذا المتصفح. يمكنك كتابة سؤالك بدلًا من ذلك.'); return; }
    const recognition = new SpeechRecognition(); recognition.lang = 'ar-SA'; recognition.interimResults = false;
    recognition.onstart = () => setListening(true); recognition.onend = () => setListening(false);
    recognition.onresult = (event: SpeechRecognitionEvent) => setQuestion(event.results[0][0].transcript);
    recognition.start();
  }

  return (
    <div className="app-shell" dir="rtl">
      <header className="topbar">
        <button className="brand" onClick={() => { setAnswer(null); setImage(null); }} aria-label="العودة للرئيسية"><span className="brand-mark"><Sparkles size={19} /></span><span>بصير <b>AI</b></span></button>
        <div className="top-actions"><button className="icon-button" onClick={() => setShowHistory(true)} aria-label="السجل"><Clock3 size={19} /></button><button className="icon-button" onClick={() => setShowSettings(true)} aria-label="الإعدادات"><Settings size={19} /></button><span className="owner-pill"><span className="owner-avatar">خ</span><span>المهندس خالد سلمان</span></span><button className="menu-button" aria-label="القائمة"><Menu size={20} /></button></div>
      </header>

      <main className="main-content">
        <section className="hero-copy"><div className="eyebrow"><span className="live-dot" /> مساعدك البصري العربي</div><h1>دع بصير <em>يرى</em> العالم معك.</h1><p>وجّه الكاميرا، اسأل بصوتك، واحصل على وصف واضح لما حولك — باللغة العربية.</p></section>
        <section className="workspace">
          <aside className="mode-panel"><p className="panel-label">ماذا تريد أن تعرف؟</p>{modes.map(({ id, label, icon: Icon, hint }) => <button key={id} className={`mode-card ${mode === id ? 'active' : ''}`} onClick={() => setMode(id)}><span className="mode-icon"><Icon size={20} /></span><span><strong>{label}</strong><small>{hint}</small></span><ChevronLeft size={16} className="mode-arrow" /></button>)}<div className="privacy-note"><ShieldCheck size={17} /><span>خصوصيتك أولًا<br /><small>لا نحتفظ بصورك</small></span></div></aside>
          <div className="vision-panel">
            <div className={`vision-stage ${image ? 'has-image' : ''}`}>{image ? <img src={image} alt="الصورة المختارة للتحليل" /> : <div className="empty-stage"><div className="stage-orbit"><div className="stage-core"><ScanLine size={31} /></div></div><h2>ماذا يوجد أمامك؟</h2><p>ابدأ بالتقاط صورة أو ارفع صورة من جهازك</p></div>}{busy && <div className="analyzing"><LoaderCircle className="spin" size={28} /><span>جاري فهم الصورة...</span></div>}</div>
            <div className="capture-actions"><button className="primary-action" onClick={openCamera}><Camera size={20} /> افتح الكاميرا</button><button className="secondary-action" onClick={() => fileRef.current?.click()}><ImagePlus size={19} /> ارفع صورة</button><input ref={fileRef} type="file" accept="image/*" hidden onChange={selectFile} /></div>
            <div className="question-box"><button className={`mic-button ${listening ? 'listening' : ''}`} onClick={toggleListening} aria-label="التحدث بالسؤال"><Mic size={20} /></button><input value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void analyze(); }} placeholder="اسأل بصير عن الصورة..." aria-label="سؤالك عن الصورة" /><button className="send-button" onClick={() => void analyze()} disabled={busy} aria-label="إرسال السؤال"><ArrowUp size={20} /></button></div>
            {answer && <article className="answer-card"><div className="answer-heading"><span className="answer-icon"><Check size={17} /></span><span>نتيجة بصير</span><button onClick={() => { if ('speechSynthesis' in window) { window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(answer); u.lang = 'ar-SA'; u.rate = speechRate; window.speechSynthesis.speak(u); } }} aria-label="استمع للنتيجة"><Volume2 size={18} /></button></div><p>{answer}</p></article>}
          </div>
        </section>
        <section className="trust-row"><div><span className="trust-icon"><Zap size={16} /></span><span><b>سريع وواضح</b><small>إجابة مصممة لتُسمع</small></span></div><div><span className="trust-icon"><ShieldCheck size={16} /></span><span><b>خصوصية مضمونة</b><small>صورك لا تُحفظ</small></span></div><div><span className="trust-icon"><Volume2 size={16} /></span><span><b>صوت عربي</b><small>استمع بدلًا من القراءة</small></span></div></section>
      </main>
      <footer><span>بصير AI</span><span>صُنع بعناية لخدمة الاستقلالية البصرية</span><span>© 2026 خالد أحمد مسعد سلمان</span></footer>

      {cameraOpen && <div className="modal-backdrop"><div className="camera-modal"><button className="close-modal" onClick={closeCamera} aria-label="إغلاق"><X /></button><video ref={videoRef} autoPlay playsInline /><div className="camera-guide" /><button className="shutter" onClick={capturePhoto} aria-label="التقاط الصورة"><span /></button></div></div>}
      {showHistory && <div className="modal-backdrop"><div className="drawer"><button className="close-modal" onClick={() => setShowHistory(false)} aria-label="إغلاق"><X /></button><p className="eyebrow">سجل بصير</p><h2>ماذا رأيت من قبل؟</h2>{history.length ? history.map((item) => <div className="history-item" key={item.id}><span className="history-icon"><FileText size={16} /></span><div><strong>{item.answer.slice(0, 75)}{item.answer.length > 75 ? '...' : ''}</strong><small>{new Date(item.created_at).toLocaleString('ar-SA')}</small></div></div>) : <p className="muted">ستظهر تحليلاتك هنا بعد أول استخدام.</p>}</div></div>}
      {showSettings && <div className="modal-backdrop"><div className="drawer settings-drawer"><button className="close-modal" onClick={() => setShowSettings(false)} aria-label="إغلاق"><X /></button><p className="eyebrow">الإعدادات</p><h2>اجعل بصير مناسبًا لك</h2><label className="setting-row"><span><strong>القراءة الصوتية</strong><small>استمع إلى الإجابات تلقائيًا</small></span><input type="checkbox" checked={voiceEnabled} onChange={(event) => setVoiceEnabled(event.target.checked)} /></label><label className="setting-row"><span><strong>سرعة القراءة</strong><small>{speechRate.toFixed(1)}x</small></span><input type="range" min="0.5" max="2" step="0.1" value={speechRate} onChange={(event) => setSpeechRate(Number(event.target.value))} /></label><a className="setting-row download-link" href="/BaseerAI_Project_Complete.zip" download><span><strong>تنزيل ملفات المشروع</strong><small>ملف مضغوط كامل (.zip)</small></span><Download size={20} /></a></div></div>}
    </div>
  );
}

declare global { interface Window { SpeechRecognition?: new () => SpeechRecognition; webkitSpeechRecognition?: new () => SpeechRecognition; } interface SpeechRecognition { lang: string; interimResults: boolean; onstart: () => void; onend: () => void; onresult: (event: SpeechRecognitionEvent) => void; start: () => void; } interface SpeechRecognitionEvent { results: { [index: number]: { [index: number]: { transcript: string } } }; } }

export default App;
