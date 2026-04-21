import React, { useState, useEffect, useRef } from 'react';
import { getPalette } from 'colorthief';
import Color from 'color';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Upload, 
  Copy, 
  Check, 
  Download, 
  History, 
  Moon, 
  Sun, 
  Eye, 
  Palette, 
  Zap, 
  Trash2, 
  Share2,
  Layout,
  Type,
  ExternalLink
} from 'lucide-react';
import { toPng } from 'html-to-image';
import confetti from 'canvas-confetti';
import { GoogleGenAI } from "@google/genai";

// --- Types ---
interface ColorData {
  hex: string;
  rgb: number[];
  name?: string;
}

interface PaletteHistory {
  id: string;
  colors: ColorData[];
  timestamp: number;
}

interface AccessibilityResult {
  ratio: number;
  level: 'Fail' | 'AA' | 'AAA';
  pass: boolean;
}

// --- Constants ---
const MAX_HISTORY = 10;
const AI_MODEL = "gemini-3-flash-preview";

// --- Utils ---
const getContrastResult = (fg: string, bg: string): AccessibilityResult => {
  try {
    const color1 = Color(fg);
    const color2 = Color(bg);
    const ratio = color1.contrast(color2);
    let level: 'Fail' | 'AA' | 'AAA' = 'Fail';
    if (ratio >= 7) level = 'AAA';
    else if (ratio >= 4.5) level = 'AA';
    
    return { ratio, level, pass: ratio >= 4.5 };
  } catch {
    return { ratio: 0, level: 'Fail', pass: false };
  }
};

export default function App() {
  // --- State ---
  const [palette, setPalette] = useState<ColorData[]>([]);
  const [history, setHistory] = useState<PaletteHistory[]>([]);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [selectedColor, setSelectedColor] = useState<ColorData | null>(null);
  const [previewTheme, setPreviewTheme] = useState({
    primary: '',
    secondary: '',
    accent: '',
    background: '',
    text: ''
  });
  const [aiPrompt, setAiPrompt] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [isShared, setIsShared] = useState(false);
  const [colorBlindness, setColorBlindness] = useState<string>('none');
  const [customContrast, setCustomContrast] = useState({ fg: '', bg: '' });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const paletteRef = useRef<HTMLDivElement>(null);

  // --- Effects ---
  useEffect(() => {
    const savedHistory = localStorage.getItem('palette_history');
    if (savedHistory) {
      setHistory(JSON.parse(savedHistory));
    }
  }, []);

  useEffect(() => {
    if (history.length > 0) {
      localStorage.setItem('palette_history', JSON.stringify(history));
    }
  }, [history]);

  useEffect(() => {
    if (palette.length > 0) {
      const bg = isDarkMode ? '#0a1921' : '#CFE9F6';
      const text = isDarkMode ? '#CFE9F6' : '#05161e';
      setPreviewTheme({
        primary: palette[0].hex,
        secondary: palette[1]?.hex || palette[0].hex,
        accent: palette[2]?.hex || palette[0].hex,
        background: bg,
        text: text
      });
      setCustomContrast({ fg: palette[0].hex, bg: bg });
    }
  }, [palette, isDarkMode]);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // --- Handlers ---
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processImage(file);
  };

  const processImage = (file: File) => {
    setIsUploading(true);
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = async () => {
        try {
          const paletteColors = await getPalette(img, 8);
          
          const formattedPalette: ColorData[] = paletteColors.map((color) => ({
            hex: color.hex(),
            rgb: color.array()
          }));

          setPalette(formattedPalette);
          addToHistory(formattedPalette);
          setIsUploading(false);
          confetti({
            particleCount: 100,
            spread: 70,
            origin: { y: 0.6 }
          });
        } catch (error) {
          console.error("Color extraction failed:", error);
          setIsUploading(false);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const addToHistory = (colors: ColorData[]) => {
    const newEntry: PaletteHistory = {
      id: Math.random().toString(36).substr(2, 9),
      colors,
      timestamp: Date.now()
    };
    setHistory(prev => [newEntry, ...prev.slice(0, MAX_HISTORY - 1)]);
  };

  const copyToClipboard = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const exportAsImage = async () => {
    if (paletteRef.current) {
      const dataUrl = await toPng(paletteRef.current);
      const link = document.createElement('a');
      link.download = 'color-palette.png';
      link.href = dataUrl;
      link.click();
    }
  };

  const generateAiPalette = async () => {
    if (!aiPrompt) return;
    setIsGeneratingAi(true);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await ai.models.generateContent({
        model: AI_MODEL,
        contents: `Generate a professional color palette for the theme: "${aiPrompt}". 
        Return exactly 6 colors in HEX format as a JSON array of strings. 
        Only return the JSON array, no other text.`,
      });
      
      const text = response.text || "[]";
      const hexColors = JSON.parse(text.match(/\[.*\]/)?.[0] || "[]");
      
      if (Array.isArray(hexColors)) {
        const newPalette: ColorData[] = hexColors.map(hex => ({
          hex,
          rgb: Color(hex).rgb().array() as number[]
        }));
        setPalette(newPalette);
        addToHistory(newPalette);
      }
    } catch (error) {
      console.error("AI Generation failed:", error);
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const exportAsCSS = () => {
    const css = palette.map((c, i) => `--color-${i + 1}: ${c.hex};`).join('\n');
    navigator.clipboard.writeText(`:root {\n${css}\n}`);
    confetti({ particleCount: 50, spread: 50 });
  };

  const exportAsTailwind = () => {
    const config = palette.reduce((acc, c, i) => ({ ...acc, [`color-${i + 1}`]: c.hex }), {});
    navigator.clipboard.writeText(JSON.stringify({ theme: { extend: { colors: config } } }, null, 2));
    confetti({ particleCount: 50, spread: 50 });
  };

  const sharePalette = async () => {
    if (palette.length === 0) return;
    const paletteText = palette.map(c => c.hex).join(', ');
    const shareData = {
      title: 'SmartColor Palette',
      text: `Check out this color palette: ${paletteText}`,
      url: window.location.href
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        setIsShared(true);
        setTimeout(() => setIsShared(false), 2000);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          // Fallback to clipboard if share fails
          navigator.clipboard.writeText(shareData.text);
          setIsShared(true);
          setTimeout(() => setIsShared(false), 2000);
          confetti({ particleCount: 50, spread: 50 });
        }
      }
    } else {
      navigator.clipboard.writeText(shareData.text);
      setIsShared(true);
      setTimeout(() => setIsShared(false), 2000);
      confetti({ particleCount: 50, spread: 50 });
    }
  };

  const deleteHistoryItem = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const newHistory = history.filter(item => item.id !== id);
    setHistory(newHistory);
    localStorage.setItem('palette_history', JSON.stringify(newHistory));
  };

  // --- Components ---
  const ColorCard = ({ color, index }: { color: ColorData, index: number }) => (
    <motion.div 
      layoutId={color.hex}
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
      className="group relative flex flex-col items-center"
    >
      <div 
        className="h-32 w-full rounded-xl shadow-lg cursor-pointer transition-transform hover:scale-105"
        style={{ backgroundColor: color.hex }}
        onClick={() => setSelectedColor(color)}
      />
      <div className="mt-3 flex flex-col items-center">
        <span className="font-mono text-sm font-black uppercase tracking-tighter">{color.hex}</span>
        <button 
          onClick={() => copyToClipboard(color.hex, index)}
          className="mt-1 flex items-center gap-1 text-xs font-bold uppercase text-black/60 hover:text-black dark:text-white/60 dark:hover:text-white"
        >
          {copiedIndex === index ? <Check size={12} /> : <Copy size={12} />}
          {copiedIndex === index ? 'Copied!' : 'Copy'}
        </button>
      </div>
    </motion.div>
  );

  return (
    <div className={`min-h-screen ${isDarkMode ? 'dark bg-[#0a1921] text-[#CFE9F6]' : 'bg-[#CFE9F6] text-[#05161e]'} font-sans`}>
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-black/10 bg-white/40 backdrop-blur-md dark:border-white/10 dark:bg-black/40">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#8FBFA8] text-[#05161e] shadow-lg shadow-[#8FBFA8]/30">
              <Palette size={24} />
            </div>
            <h1 className="text-xl font-black tracking-tight uppercase">ColorCraft</h1>
          </div>
          
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setIsDarkMode(!isDarkMode)}
              className="rounded-full p-2 hover:bg-black/5 dark:hover:bg-white/5"
            >
              {isDarkMode ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <div className="hidden h-6 w-px bg-black/10 dark:bg-white/10 sm:block" />
            <button 
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="flex items-center gap-2 rounded-full bg-[#05161e] px-4 py-2 text-sm font-bold text-white shadow-lg transition-all hover:bg-black disabled:opacity-50 dark:bg-[#8FBFA8] dark:text-[#05161e]"
            >
              {isUploading ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              ) : (
                <Upload size={16} />
              )}
              <span>{isUploading ? 'Processing...' : 'Upload Image'}</span>
            </button>
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleImageUpload} 
              className="hidden" 
              accept="image/*" 
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          
          {/* Left Column: Editor & Palette */}
          <div className="lg:col-span-8 space-y-8">
            
            {/* AI Generator */}
            <section className="rounded-2xl border border-black/10 bg-white/60 p-6 shadow-sm backdrop-blur-sm dark:border-white/10 dark:bg-black/60">
              <div className="mb-4 flex items-center gap-2">
                <Zap size={18} className="text-amber-600" />
                <h2 className="text-lg font-black uppercase">AI Palette Generator</h2>
              </div>
              <div className="flex gap-2">
                <input 
                  type="text" 
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="e.g., 'Sunset at the beach' or 'Cyberpunk neon'"
                  className="flex-1 rounded-xl border border-black/10 bg-white/50 px-4 py-2 text-sm font-bold placeholder:text-black/40 focus:border-black/20 focus:outline-none dark:border-white/10 dark:bg-black/50 dark:placeholder:text-white/40"
                />
                <button 
                  onClick={generateAiPalette}
                  disabled={isGeneratingAi || !aiPrompt}
                  className="rounded-xl bg-[#05161e] px-6 py-2 text-sm font-black uppercase text-white transition-all hover:bg-black disabled:opacity-50 dark:bg-[#8FBFA8] dark:text-[#05161e]"
                >
                  {isGeneratingAi ? 'Generating...' : 'Generate'}
                </button>
              </div>
            </section>

            {/* Main Palette Display */}
            <section ref={paletteRef} className="rounded-2xl border border-black/10 bg-white/60 p-6 shadow-sm backdrop-blur-sm dark:border-white/10 dark:bg-black/60">
              <div className="mb-6 flex items-center justify-between">
                <h2 className="text-lg font-black uppercase">Generated Palette</h2>
                <div className="flex gap-2">
                  <button onClick={exportAsImage} className="flex items-center gap-1 rounded-lg border border-black/10 px-3 py-1.5 text-xs font-bold uppercase hover:bg-white/40 dark:border-white/10 dark:hover:bg-black/40">
                    <Download size={14} />
                    PNG
                  </button>
                  <button 
                    onClick={sharePalette}
                    className="flex items-center gap-1 rounded-lg border border-black/10 px-3 py-1.5 text-xs font-bold uppercase hover:bg-white/40 dark:border-white/10 dark:hover:bg-black/40 transition-colors"
                  >
                    {isShared ? <Check size={14} className="text-green-600" /> : <Share2 size={14} />}
                    {isShared ? 'Copied!' : 'Share'}
                  </button>
                </div>
              </div>

              {palette.length > 0 ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                  {palette.map((color, i) => (
                    <ColorCard key={`${color.hex}-${i}`} color={color} index={i} />
                  ))}
                </div>
              ) : (
                <div className="flex h-48 flex-col items-center justify-center rounded-xl border-2 border-dashed border-black/10 dark:border-white/10">
                  <Palette size={48} className="mb-2 text-black/20 dark:text-white/20" />
                  <p className="text-sm font-bold text-black/60 dark:text-white/60">Upload an image or use AI to start</p>
                </div>
              )}
            </section>

            {/* Live Theme Preview */}
            <section className="rounded-2xl border border-black/10 bg-white/60 p-6 shadow-sm backdrop-blur-sm dark:border-white/10 dark:bg-black/60">
              <div className="mb-6 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layout size={18} className="text-[#05161e] dark:text-[#8FBFA8]" />
                  <h2 className="text-lg font-black uppercase">Live Theme Builder</h2>
                </div>
              </div>

              <div 
                className="overflow-hidden rounded-xl border border-black/10 shadow-inner dark:border-white/10"
                style={{ backgroundColor: previewTheme.background, color: previewTheme.text }}
              >
                {/* Mock UI */}
                <nav className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: `${previewTheme.text}20` }}>
                  <div className="flex items-center gap-2 font-bold">
                    <div className="h-6 w-6 rounded" style={{ backgroundColor: previewTheme.primary }} />
                    Brand
                  </div>
                  <div className="flex gap-4 text-xs font-medium opacity-70">
                    <span>Home</span>
                    <span>Products</span>
                    <span>About</span>
                  </div>
                </nav>
                
                <div className="p-8">
                  <div className="max-w-md space-y-4">
                    <h3 className="text-3xl font-bold leading-tight">Design with confidence using your palette.</h3>
                    <p className="text-sm opacity-70">This is a live preview of how your colors look in a real interface. You can assign colors to different roles below.</p>
                    <div className="flex gap-3">
                      <button className="rounded-lg px-6 py-2 text-sm font-bold text-white shadow-lg" style={{ backgroundColor: previewTheme.primary }}>
                        Primary Action
                      </button>
                      <button className="rounded-lg border px-6 py-2 text-sm font-bold" style={{ borderColor: previewTheme.secondary, color: previewTheme.secondary }}>
                        Secondary
                      </button>
                    </div>
                  </div>

                  <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2">
                    {[1, 2].map(i => (
                      <div key={i} className="rounded-xl border p-4" style={{ borderColor: `${previewTheme.text}10`, backgroundColor: `${previewTheme.text}05` }}>
                        <div className="mb-3 h-8 w-8 rounded-lg" style={{ backgroundColor: previewTheme.accent }} />
                        <h4 className="mb-2 font-bold">Feature {i}</h4>
                        <p className="text-xs opacity-60">Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor.</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Theme Controls */}
              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                {['primary', 'secondary', 'accent', 'background', 'text'].map((role) => (
                  <div key={role} className="space-y-2">
                    <label className="text-xs font-black uppercase text-black/60 dark:text-white/60">{role}</label>
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        <div 
                          className="h-8 w-8 shrink-0 rounded-lg border border-black/10 dark:border-white/10" 
                          style={{ backgroundColor: previewTheme[role as keyof typeof previewTheme] }} 
                        />
                        <input 
                          type="text"
                          value={previewTheme[role as keyof typeof previewTheme]}
                          onChange={(e) => setPreviewTheme(prev => ({ ...prev, [role]: e.target.value }))}
                          className="w-full rounded-lg border border-black/10 bg-white/40 px-2 py-1 text-xs font-mono font-bold focus:outline-none dark:border-white/10 dark:bg-black/40"
                          placeholder="#000000"
                        />
                      </div>
                      <select 
                        value={palette.some(c => c.hex === previewTheme[role as keyof typeof previewTheme]) ? previewTheme[role as keyof typeof previewTheme] : ''}
                        onChange={(e) => e.target.value && setPreviewTheme(prev => ({ ...prev, [role]: e.target.value }))}
                        className="w-full rounded-lg border border-black/10 bg-white/40 p-1 text-[10px] font-bold focus:outline-none dark:border-white/10 dark:bg-black/40"
                      >
                        <option value="">Select from palette...</option>
                        {palette.map(c => (
                          <option key={c.hex} value={c.hex}>{c.hex}</option>
                        ))}
                        <option value={isDarkMode ? '#0a1921' : '#CFE9F6'}>Default Bg</option>
                        <option value={isDarkMode ? '#CFE9F6' : '#05161e'}>Default Text</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Right Column: Accessibility & History */}
          <div className="lg:col-span-4 space-y-8">
            
            {/* Accessibility Panel */}
            <section className="rounded-2xl border border-black/10 bg-white/60 p-6 shadow-sm backdrop-blur-sm dark:border-white/10 dark:bg-black/60">
              <div className="mb-6 flex items-center gap-2">
                <Eye size={18} className="text-purple-600" />
                <h2 className="text-lg font-black uppercase">Accessibility</h2>
              </div>

              <div className="space-y-6">
                {/* Contrast Checker */}
                <div className="space-y-4">
                  <h3 className="text-xs font-black uppercase text-black/60 dark:text-white/60">Theme Contrast</h3>
                  <div className="space-y-2">
                    {[
                      { label: 'Text on Bg', fg: previewTheme.text, bg: previewTheme.background },
                      { label: 'Primary on Bg', fg: previewTheme.primary, bg: previewTheme.background },
                      { label: 'Secondary on Bg', fg: previewTheme.secondary, bg: previewTheme.background },
                      { label: 'Accent on Bg', fg: previewTheme.accent, bg: previewTheme.background },
                    ].map((pair, i) => {
                      const result = getContrastResult(pair.fg, pair.bg);
                      return (
                        <div key={i} className="flex items-center justify-between rounded-xl bg-white/40 p-3 dark:bg-black/40">
                          <div className="flex flex-col">
                            <span className="text-xs font-bold">{pair.label}</span>
                            <span className="font-mono text-[10px] opacity-60">{result.ratio.toFixed(2)}:1</span>
                          </div>
                          <div className="flex gap-1">
                            <div className={`rounded px-2 py-0.5 text-[10px] font-black ${result.ratio >= 4.5 ? 'bg-green-500/20 text-green-700 dark:text-green-400' : 'bg-red-500/20 text-red-700 dark:text-red-400'}`}>
                              AA
                            </div>
                            <div className={`rounded px-2 py-0.5 text-[10px] font-black ${result.ratio >= 7 ? 'bg-green-500/20 text-green-700 dark:text-green-400' : 'bg-red-500/20 text-red-700 dark:text-red-400'}`}>
                              AAA
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Custom Checker */}
                  <div className="mt-4 space-y-3 rounded-2xl border border-black/5 bg-black/5 p-4 dark:border-white/5 dark:bg-white/5">
                    <h4 className="text-[10px] font-black uppercase opacity-60">Custom Pair Check</h4>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="text-[9px] font-bold uppercase opacity-50">Foreground</label>
                        <select 
                          value={customContrast.fg}
                          onChange={(e) => setCustomContrast(prev => ({ ...prev, fg: e.target.value }))}
                          className="w-full rounded-lg border border-black/10 bg-white/40 p-1 text-[10px] font-bold focus:outline-none dark:border-white/10 dark:bg-black/40"
                        >
                          {palette.map(c => <option key={c.hex} value={c.hex}>{c.hex}</option>)}
                          <option value="#ffffff">White</option>
                          <option value="#000000">Black</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[9px] font-bold uppercase opacity-50">Background</label>
                        <select 
                          value={customContrast.bg}
                          onChange={(e) => setCustomContrast(prev => ({ ...prev, bg: e.target.value }))}
                          className="w-full rounded-lg border border-black/10 bg-white/40 p-1 text-[10px] font-bold focus:outline-none dark:border-white/10 dark:bg-black/40"
                        >
                          {palette.map(c => <option key={c.hex} value={c.hex}>{c.hex}</option>)}
                          <option value="#ffffff">White</option>
                          <option value="#000000">Black</option>
                        </select>
                      </div>
                    </div>
                    
                    {customContrast.fg && customContrast.bg && (
                      <div className="flex items-center justify-between pt-2 border-t border-black/5 dark:border-white/5">
                        <div className="flex flex-col">
                          <span className="text-lg font-black">{getContrastResult(customContrast.fg, customContrast.bg).ratio.toFixed(2)}</span>
                          <span className="text-[9px] font-bold opacity-50">Contrast Ratio</span>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <div className="flex gap-1">
                            <span className="text-[9px] font-bold">Normal:</span>
                            <span className={`text-[9px] font-black ${getContrastResult(customContrast.fg, customContrast.bg).ratio >= 4.5 ? 'text-green-600' : 'text-red-600'}`}>
                              {getContrastResult(customContrast.fg, customContrast.bg).ratio >= 4.5 ? 'PASS (AA)' : 'FAIL'}
                            </span>
                          </div>
                          <div className="flex gap-1">
                            <span className="text-[9px] font-bold">Large:</span>
                            <span className={`text-[9px] font-black ${getContrastResult(customContrast.fg, customContrast.bg).ratio >= 3 ? 'text-green-600' : 'text-red-600'}`}>
                              {getContrastResult(customContrast.fg, customContrast.bg).ratio >= 3 ? 'PASS (AA)' : 'FAIL'}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Color Blindness Simulation */}
                <div className="space-y-3">
                  <h3 className="text-xs font-black uppercase text-black/60 dark:text-white/60">Color Blindness</h3>
                  <select 
                    value={colorBlindness}
                    onChange={(e) => setColorBlindness(e.target.value)}
                    className="w-full rounded-xl border border-black/10 bg-white/40 px-4 py-2 text-sm font-bold focus:outline-none dark:border-white/10 dark:bg-black/40"
                  >
                    <option value="none">Normal Vision</option>
                    <option value="protanopia">Protanopia (Red-Blind)</option>
                    <option value="deuteranopia">Deuteranopia (Green-Blind)</option>
                    <option value="tritanopia">Tritanopia (Blue-Blind)</option>
                    <option value="achromatopsia">Achromatopsia (Monochrome)</option>
                  </select>
                  <p className="text-[10px] font-bold italic text-black/40 dark:text-white/40">Simulates how your palette appears to users with color vision deficiencies.</p>
                </div>

                {/* Export Config */}
                <div className="space-y-3">
                  <h3 className="text-xs font-black uppercase text-black/60 dark:text-white/60">Export Config</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <button 
                      onClick={exportAsCSS}
                      className="flex items-center justify-center gap-2 rounded-lg border border-black/10 py-2 text-xs font-black uppercase hover:bg-white/40 dark:border-white/10 dark:hover:bg-black/40"
                    >
                      <Type size={14} />
                      CSS Vars
                    </button>
                    <button 
                      onClick={exportAsTailwind}
                      className="flex items-center justify-center gap-2 rounded-lg border border-black/10 py-2 text-xs font-black uppercase hover:bg-white/40 dark:border-white/10 dark:hover:bg-black/40"
                    >
                      <Zap size={14} />
                      Tailwind
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* History Panel */}
            <section className="rounded-2xl border border-black/10 bg-white/60 p-6 shadow-sm backdrop-blur-sm dark:border-white/10 dark:bg-black/60">
              <div className="mb-6 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History size={18} className="text-orange-600" />
                  <h2 className="text-lg font-black uppercase">History</h2>
                </div>
                {history.length > 0 && (
                  <button 
                    onClick={() => { setHistory([]); localStorage.removeItem('palette_history'); }}
                    className="text-black/40 hover:text-red-600 dark:text-white/40"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>

              <div className="space-y-4">
                {history.length > 0 ? (
                  history.map((item) => (
                    <div 
                      key={item.id} 
                      onClick={() => setPalette(item.colors)}
                      className="group relative cursor-pointer space-y-2 rounded-xl border border-black/5 p-2 transition-all hover:border-black/20 hover:bg-white/40 dark:border-white/5 dark:hover:border-white/20 dark:hover:bg-black/40"
                    >
                      <button 
                        onClick={(e) => deleteHistoryItem(item.id, e)}
                        className="absolute -right-2 -top-2 z-10 rounded-full bg-red-500 p-1.5 text-white shadow-lg transition-all hover:bg-red-600 hover:scale-110 active:scale-95"
                        title="Delete from history"
                      >
                        <Trash2 size={12} />
                      </button>
                      <div className="flex h-6 w-full overflow-hidden rounded-md">
                        {item.colors.map((c, i) => (
                          <div key={i} className="h-full flex-1" style={{ backgroundColor: c.hex }} />
                        ))}
                      </div>
                      <div className="flex items-center justify-between px-1">
                        <span className="text-[10px] font-bold text-black/40 dark:text-white/40">{new Date(item.timestamp).toLocaleDateString()}</span>
                        <ExternalLink size={10} className="opacity-0 group-hover:opacity-100" />
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="py-8 text-center text-sm font-bold text-black/40 dark:text-white/40">No history yet</p>
                )}
              </div>
            </section>
          </div>
        </div>
      </main>

      {/* Color Detail Modal (Simplified) */}
      <AnimatePresence>
        {selectedColor && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-slate-900"
            >
              <div className="h-48 w-full" style={{ backgroundColor: selectedColor.hex }} />
              <div className="p-8">
                <div className="mb-6 flex items-center justify-between">
                  <h3 className="text-2xl font-black uppercase tracking-tighter">{selectedColor.hex}</h3>
                  <button onClick={() => setSelectedColor(null)} className="rounded-full bg-black/5 p-2 hover:bg-black/10 dark:bg-white/5 dark:hover:bg-white/10">
                    <Trash2 size={20} className="rotate-45" />
                  </button>
                </div>
                
                <div className="space-y-4">
                  <div className="flex items-center justify-between rounded-xl bg-black/5 p-3 dark:bg-white/5">
                    <span className="text-xs font-black text-black/40 dark:text-white/40 uppercase">RGB</span>
                    <span className="font-mono text-sm font-bold">{selectedColor.rgb.join(', ')}</span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-black/5 p-3 dark:bg-white/5">
                    <span className="text-xs font-black text-black/40 dark:text-white/40 uppercase">HSL</span>
                    <span className="font-mono text-sm font-bold">{Color(selectedColor.hex).hsl().string()}</span>
                  </div>
                </div>

                <button 
                  onClick={() => copyToClipboard(selectedColor.hex, -1)}
                  className="mt-8 w-full rounded-2xl bg-[#05161e] py-4 font-black uppercase text-white transition-all hover:bg-black dark:bg-[#8FBFA8] dark:text-[#05161e]"
                >
                  Copy HEX Code
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Global CSS for Color Blindness Simulation */}
      <style dangerouslySetInnerHTML={{ __html: `
        ${colorBlindness === 'protanopia' ? 'body { filter: url("#protanopia"); }' : ''}
        ${colorBlindness === 'deuteranopia' ? 'body { filter: url("#deuteranopia"); }' : ''}
        ${colorBlindness === 'tritanopia' ? 'body { filter: url("#tritanopia"); }' : ''}
        ${colorBlindness === 'achromatopsia' ? 'body { filter: grayscale(100%); }' : ''}
      `}} />

      {/* SVG Filters for Color Blindness */}
      <svg className="hidden">
        <defs>
          <filter id="protanopia">
            <feColorMatrix type="matrix" values="0.567, 0.433, 0, 0, 0 0.558, 0.442, 0, 0, 0 0, 0.242, 0.758, 0, 0 0, 0, 0, 1, 0" />
          </filter>
          <filter id="deuteranopia">
            <feColorMatrix type="matrix" values="0.625, 0.375, 0, 0, 0 0.7, 0.3, 0, 0, 0 0, 0.3, 0.7, 0, 0 0, 0, 0, 1, 0" />
          </filter>
          <filter id="tritanopia">
            <feColorMatrix type="matrix" values="0.95, 0.05, 0, 0, 0 0, 0.433, 0.567, 0, 0 0, 0.475, 0.525, 0, 0 0, 0, 0, 1, 0" />
          </filter>
        </defs>
      </svg>
    </div>
  );
}
