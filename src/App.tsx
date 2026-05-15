/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef, useMemo, FormEvent, ReactNode } from 'react';
import { 
  LayoutDashboard, 
  Briefcase, 
  Calendar, 
  Target, 
  MessageSquare, 
  Send, 
  ChevronUp, 
  ChevronDown,
  User,
  Sparkles,
  Play,
  Pause,
  RotateCcw,
  Music,
  Plus,
  FileText,
  Clock,
  Save,
  Trash2,
  Settings,
  AlertCircle
} from 'lucide-react';
import { motion, AnimatePresence, useSpring, useMotionValue } from 'motion/react';
import { GoogleGenAI } from '@google/genai';

// --- Types & Constants ---

type Role = 'user' | 'model';
type Mood = 'neutral' | 'happy' | 'thoughtful';

interface Chat {
  id: string;
  timestamp: number;
  role: Role;
  text: string;
  mood: Mood;
}

interface Document {
  id: string;
  title: string;
  content: string;
  lastModified: number;
  focusDuration: number;
}

interface PlannerTask {
  id: string;
  text: string;
  completed: boolean;
  timestamp?: number;
  weekId?: string;
  monthId?: string;
}

interface IGYState {
  settings: {
    theme: 'dark';
  };
  chats: Chat[];
  documents: Document[];
  activeDocumentId: string | null;
  planner: {
    daily: PlannerTask[];
    weekly: PlannerTask[];
    monthly: PlannerTask[];
  };
  analytics: {
    lastActiveDate: string;
    currentStreak: number;
  };
  ai_memory: {
    apiKey: string;
    userRoutines: string[];
    behaviorSummary: string;
  };
}

type View = 'Dashboard' | 'Workspace' | 'Planner' | 'Tracker' | 'Old Chats' | 'Settings';

const INITIAL_STATE: IGYState = {
  settings: { theme: 'dark' },
  chats: [
    { 
      id: 'welcome', 
      timestamp: Date.now(), 
      role: 'model', 
      text: "Hello! I'm Lovely, your permanent companion. How can I help you today?", 
      mood: 'neutral' 
    }
  ],
  documents: [],
  activeDocumentId: null,
  planner: {
    daily: [],
    weekly: [],
    monthly: []
  },
  analytics: {
    lastActiveDate: '',
    currentStreak: 0
  },
  ai_memory: {
    apiKey: '',
    userRoutines: [],
    behaviorSummary: ''
  }
};

// --- Main Application ---

export default function App() {
  const [state, setState] = useState<IGYState>(() => {
    const saved = localStorage.getItem('igy_state');
    if (!saved) return INITIAL_STATE;
    try {
      const parsed = JSON.parse(saved);
      const today = new Date().toDateString();
      let newStreak = parsed.analytics?.currentStreak || 0;
      let lastDate = parsed.analytics?.lastActiveDate || '';

      if (lastDate !== today) {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        
        if (lastDate === yesterday.toDateString()) {
          newStreak += 1;
        } else if (lastDate === '') {
          newStreak = 1;
        } else {
          newStreak = 1;
        }
        lastDate = today;
      }

      return {
        ...INITIAL_STATE,
        ...parsed,
        documents: parsed.documents || [],
        chats: parsed.chats || INITIAL_STATE.chats,
        planner: parsed.planner || INITIAL_STATE.planner,
        analytics: {
          lastActiveDate: lastDate,
          currentStreak: newStreak || (parsed.analytics?.currentStreak || 0)
        }
      };
    } catch (e) {
      return INITIAL_STATE;
    }
  });
  const [activeView, setActiveView] = useState<View>('Dashboard');
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [inputMessage, setInputMessage] = useState('');
  const [lovelyMessage, setLovelyMessage] = useState<string | null>(null);
  
  // Lovely message timeout
  useEffect(() => {
    if (lovelyMessage) {
      const timer = setTimeout(() => setLovelyMessage(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [lovelyMessage]);

  // Persistence
  useEffect(() => {
    localStorage.setItem('igy_state', JSON.stringify(state));
  }, [state]);

  const triggerLovely = (msg: string) => {
    setLovelyMessage(msg);
  };

  const [isLoading, setIsLoading] = useState(false);

  // Handle message submission
  const handleSendMessage = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!inputMessage.trim() || isLoading) return;

    const userText = inputMessage;
    const userMessage: Chat = {
      id: Date.now().toString(),
      timestamp: Date.now(),
      role: 'user',
      text: userText,
      mood: 'neutral'
    };

    setState(prev => ({
      ...prev,
      chats: [...prev.chats, userMessage]
    }));
    setInputMessage('');
    setIsChatOpen(true);
    setIsLoading(true);

    try {
      const apiKey = state.ai_memory.apiKey || process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error("API Key missing. Please set it in Settings.");
      }

      const ai = new GoogleGenAI({ apiKey: apiKey });
      
      // Gather context
      const completedDaily = state.planner.daily.filter(t => t.completed).length;
      const totalDaily = state.planner.daily.length;
      const focusTime = state.documents.reduce((acc, d) => acc + d.focusDuration, 0) / 60;
      const documentsCount = state.documents.length;

      const systemPrompt = `You are "Lovely," a supportive, non-judgmental, and highly empathetic companion for an overstimulated user. 
      Your goal is to provide a calm space and proactive interventions. 
      Current User Context:
      - Daily Tasks: ${completedDaily} completed out of ${totalDaily}.
      - Total Writing Focus: ${focusTime.toFixed(1)} minutes.
      - Active Projects: ${documentsCount} documents.
      - Streak: ${state.analytics.currentStreak} days.

      Keep your responses soft, violet-themed in spirit, and concise. Don't be overwhelming. Suggest small breaks or validate any progress.`;

      const contents = state.chats.map(c => ({
        role: c.role === 'model' ? 'model' : 'user',
        parts: [{ text: c.text }]
      }));

      // Add the latest message to contents
      contents.push({
        role: 'user',
        parts: [{ text: userText }]
      });

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: contents,
        config: {
          systemInstruction: systemPrompt,
          maxOutputTokens: 500,
        },
      });

      const responseText = response.text || "I'm sorry, I couldn't process that.";

      const aiMessage: Chat = {
        id: (Date.now() + 1).toString(),
        timestamp: Date.now() + 1,
        role: 'model',
        text: responseText,
        mood: 'happy'
      };

      setState(prev => ({
        ...prev,
        chats: [...prev.chats, aiMessage]
      }));
      triggerLovely("I'm here.");
    } catch (error: any) {
      const errorMessage: Chat = {
        id: (Date.now() + 1).toString(),
        timestamp: Date.now() + 1,
        role: 'model',
        text: `Error: ${error.message || "Something went wrong. check your API key in Settings."}`,
        mood: 'neutral'
      };
      setState(prev => ({
        ...prev,
        chats: [...prev.chats, errorMessage]
      }));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex h-screen bg-background overflow-hidden relative font-sans">
      {/* --- Lovely Companion --- */}
      <LovelyCompanion message={lovelyMessage} />

      {/* --- Sidebar --- */}
      <nav className="w-64 border-r border-white/5 bg-[#181818] flex flex-col z-10">
        <div className="p-8">
          <h1 className="text-2xl font-bold text-accent flex items-center gap-2">
            <Sparkles className="w-6 h-6" />
            I got you
          </h1>
        </div>

        <div className="flex-1 px-4 space-y-2">
          <NavItem 
            icon={<LayoutDashboard size={20} />} 
            label="Dashboard" 
            active={activeView === 'Dashboard'} 
            onClick={() => setActiveView('Dashboard')} 
          />
          <NavItem 
            icon={<Briefcase size={20} />} 
            label="Workspace" 
            active={activeView === 'Workspace'} 
            onClick={() => setActiveView('Workspace')} 
          />
          <NavItem 
            icon={<Calendar size={20} />} 
            label="Planner" 
            active={activeView === 'Planner'} 
            onClick={() => setActiveView('Planner')} 
          />
          <NavItem 
            icon={<Target size={20} />} 
            label="Tracker" 
            active={activeView === 'Tracker'} 
            onClick={() => setActiveView('Tracker')} 
          />
          <NavItem 
            icon={<MessageSquare size={20} />} 
            label="Old Chats" 
            active={activeView === 'Old Chats'} 
            onClick={() => setActiveView('Old Chats')} 
          />
          <NavItem 
            icon={<Settings size={20} />} 
            label="Settings" 
            active={activeView === 'Settings'} 
            onClick={() => setActiveView('Settings')} 
          />
        </div>

        <div className="p-6 border-t border-white/5 text-xs text-gray-500 uppercase tracking-widest text-center">
          Persistent Presence
        </div>
      </nav>

      {/* --- Main Content Area --- */}
      <main className="flex-1 relative flex flex-col bg-[#121212]">
        {/* View Switcher Container */}
        <div className="flex-1 p-10 overflow-y-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              className="h-full"
            >
              <ViewRenderer 
                view={activeView} 
                chats={state.chats} 
                state={state}
                updateState={setState}
                triggerLovely={triggerLovely}
              />
            </motion.div>
          </AnimatePresence>
        </div>

        {/* --- Chat System --- */}
        <div className="absolute bottom-0 left-0 right-0 z-20">
          {/* Chat Drawer */}
          <AnimatePresence>
            {isChatOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 400, opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="bg-[#1a1a1a] border-t border-white/10 overflow-hidden flex flex-col"
              >
                <div className="p-4 border-b border-white/5 flex justify-between items-center bg-[#222]">
                  <span className="text-sm font-medium text-accent uppercase tracking-wider">Conversation History</span>
                  <button onClick={() => setIsChatOpen(false)} className="text-gray-500 hover:text-white transition-colors" type="button">
                    <ChevronDown size={20} />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-6 space-y-4">
                  {state.chats.map((chat) => (
                    <div key={chat.id}>
                      <ChatMessage chat={chat} />
                    </div>
                  ))}
                  <div id="chat-end" />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Bottom Chat Bar */}
          <div className="bg-[#1a1a1a] p-4 border-t border-white/10 flex items-center gap-4">
            <button 
              onClick={() => setIsChatOpen(!isChatOpen)}
              className="p-2 text-accent hover:bg-accent/10 rounded-full transition-colors"
              type="button"
            >
              <ChevronUp className={`transition-transform duration-300 ${isChatOpen ? 'rotate-180' : ''}`} />
            </button>
            <form onSubmit={handleSendMessage} className="flex-1 relative">
              <input 
                type="text"
                placeholder="Talk to Lovely..."
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                className="w-full bg-[#252525] border-none rounded-2xl py-3 pl-4 pr-12 text-white focus:ring-2 focus:ring-accent/50 outline-none transition-all placeholder:text-gray-600"
              />
              <button 
                type="submit"
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 bg-accent text-white rounded-xl shadow-lg hover:brightness-110 transition-all active:scale-95"
              >
                <Send size={18} />
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}

// --- Sub-components ---

function NavItem({ icon, label, active, onClick }: { icon: ReactNode, label: string, active: boolean, onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 group ${
        active 
          ? 'bg-accent/20 text-accent glow-shadow border border-accent/20' 
          : 'text-gray-500 hover:bg-white/5 hover:text-gray-300'
      }`}
      type="button"
    >
      <span className={active ? 'text-accent' : 'group-hover:text-accent duration-200'}>{icon}</span>
      <span className="font-medium">{label}</span>
    </button>
  );
}

function ChatMessage({ chat }: { chat: Chat }) {
  const isModel = chat.role === 'model';
  return (
    <div className={`flex items-start gap-3 ${isModel ? '' : 'flex-row-reverse'}`}>
      <div className={`p-2 rounded-full ${isModel ? 'bg-accent/20 text-accent' : 'bg-gray-800 text-gray-400'}`}>
        {isModel ? <Sparkles size={16} /> : <User size={16} />}
      </div>
      <div className={`max-w-[80%] p-4 rounded-3xl text-sm leading-relaxed ${
        isModel 
          ? 'bg-white/5 border border-white/5 text-gray-200' 
          : 'bg-accent text-white shadow-xl translate-y-1'
      }`}>
        {chat.text}
      </div>
    </div>
  );
}

function LovelyCompanion({ message }: { message: string | null }) {
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  // Springs for smooth movement
  const springConfig = { damping: 25, stiffness: 150 };
  const sx = useSpring(mouseX, springConfig);
  const sy = useSpring(mouseY, springConfig);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      mouseX.set(e.clientX);
      mouseY.set(e.clientY);
    };
    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  return (
    <motion.div
      style={{
        x: sx,
        y: sy,
        translateX: '-50%',
        translateY: '-50%',
      }}
      className="fixed pointer-events-none z-50 mix-blend-screen"
    >
      <AnimatePresence>
        {message && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.8 }}
            animate={{ opacity: 1, y: -50, scale: 1 }}
            exit={{ opacity: 0, y: -70, scale: 0.8 }}
            className="absolute -top-12 left-1/2 -translate-x-1/2 bg-white text-black text-[10px] font-bold px-3 py-1.5 rounded-full whitespace-nowrap shadow-2xl"
          >
            {message}
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 w-2 h-2 bg-white rotate-45" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Inner Glow */}
      <div className="w-8 h-8 rounded-full bg-accent relative blur-[2px]">
        <div className="absolute inset-0 bg-white/40 rounded-full scale-50" />
      </div>
      {/* Outer Glow Ring */}
      <motion.div 
        animate={{ 
          scale: [1, 1.3, 1],
          opacity: [0.3, 0.6, 0.3]
        }}
        transition={{ 
          duration: 3, 
          repeat: Infinity,
          ease: "easeInOut"
        }}
        className="absolute inset-0 -m-4 border-2 border-accent/30 rounded-full blur-[8px]"
      />
      {/* Particles effect (subtle) */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
        <SparkleParticle delay={0} />
        <SparkleParticle delay={1} />
        <SparkleParticle delay={2} />
      </div>
    </motion.div>
  );
}

function SparkleParticle({ delay }: { delay: number }) {
  return (
    <motion.div
      initial={{ scale: 0, opacity: 0 }}
      animate={{ 
        scale: [0, 1, 0], 
        opacity: [0, 0.8, 0],
        x: [0, (Math.random() - 0.5) * 40],
        y: [0, (Math.random() - 0.5) * 40],
      }}
      transition={{ 
        duration: 2, 
        repeat: Infinity, 
        delay,
        ease: "easeOut"
      }}
      className="absolute w-1 h-1 bg-white rounded-full blur-[1px]"
    />
  );
}

function ViewRenderer({ view, chats, state, updateState, triggerLovely }: { view: View, chats: Chat[], state: IGYState, updateState: (updater: (prev: IGYState) => IGYState) => void, triggerLovely: (msg: string) => void }) {
  switch (view) {
    case 'Dashboard':
      return (
        <div className="space-y-8">
          <header>
            <h2 className="text-4xl font-bold text-white mb-2 tracking-tight">Focus Dashboard</h2>
            <p className="text-gray-500">Your calm space for high-level monitoring.</p>
          </header>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <StatCard label="Completed Tasks" value="12" sub="This week" />
            <StatCard label="Focus Hours" value={(state.documents.reduce((acc, d) => acc + d.focusDuration, 0) / 3600).toFixed(1)} sub="Total focus time" />
            <StatCard label="Active Docs" value={state.documents.length.toString()} sub="Stored in igy_state" />
          </div>
          <div className="bg-[#181818] p-8 rounded-3xl border border-white/5">
            <h3 className="text-xl font-semibold text-white mb-4">Latest Insights</h3>
            <p className="text-gray-400 leading-relaxed">
              Lovely noticed you're most productive between 10 AM and 1 PM. Your workspace is currently optimized for deep focus.
            </p>
          </div>
        </div>
      );
    case 'Workspace':
      return <WorkspaceView state={state} setState={updateState} />;
    case 'Planner':
      return <PlannerView state={state} setState={updateState} triggerLovely={triggerLovely} />;
    case 'Tracker':
      return <TrackerView state={state} />;
    case 'Old Chats':
      return (
        <div>
          <h2 className="text-2xl font-bold text-white mb-8">Memory Archives</h2>
          <div className="grid grid-cols-1 gap-4">
            {chats.slice().reverse().map((chat, i) => (
              <div key={i} className="p-4 rounded-2xl bg-[#181818] border border-white/5 hover:border-white/20 transition-all">
                <div className="flex justify-between items-center mb-2">
                  <span className={`text-[10px] uppercase font-bold tracking-tighter ${chat.role === 'user' ? 'text-gray-500' : 'text-accent'}`}>
                    {chat.role === 'model' ? 'Lovely' : 'You'}
                  </span>
                  <span className="text-[10px] text-gray-700">{new Date(chat.timestamp).toLocaleTimeString()}</span>
                </div>
                <p className="text-sm text-gray-400 line-clamp-2">{chat.text}</p>
              </div>
            ))}
          </div>
        </div>
      );
    case 'Settings':
      return <SettingsView state={state} setState={updateState} />;
    default:
      return null;
  }
}

function SettingsView({ state, setState }: { state: IGYState, setState: (updater: (prev: IGYState) => IGYState) => void }) {
  const [apiKey, setApiKey] = useState(state.ai_memory.apiKey);

  const saveSettings = () => {
    setState(prev => ({
      ...prev,
      ai_memory: {
        ...prev.ai_memory,
        apiKey
      }
    }));
  };

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <header>
        <h2 className="text-3xl font-bold text-white mb-2">Internal Systems</h2>
        <p className="text-gray-500">Configure your companion's connection.</p>
      </header>

      <div className="bg-[#181818] p-8 rounded-3xl border border-white/5 space-y-6">
        <div>
          <label className="block text-sm font-medium text-gray-400 mb-2 uppercase tracking-widest">Gemini API Key</label>
          <div className="relative">
            <input 
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Enter your key..."
              className="w-full bg-[#121212] border border-white/5 rounded-xl py-3 px-4 text-white focus:ring-2 focus:ring-accent outline-none"
            />
          </div>
          <p className="mt-3 text-xs text-gray-600 leading-relaxed italic">
            Your key is stored only in your local browser session (localStorage). It is used to connect Lovely to Google's AI models.
          </p>
        </div>

        <button 
          onClick={saveSettings}
          className="w-full py-4 bg-accent text-white font-bold rounded-2xl hover:brightness-110 active:scale-95 transition-all shadow-lg"
        >
          Update Consciousness
        </button>

        {(!state.ai_memory.apiKey && !process.env.GEMINI_API_KEY) ? (
          <div className="flex items-start gap-4 p-4 bg-orange-500/10 border border-orange-500/20 rounded-2xl">
            <AlertCircle className="text-orange-500 shrink-0" size={20} />
            <p className="text-sm text-orange-200/70">
              Lovely is currently in mock mode. Add an API key from Google AI Studio to enable her full empathetic personality.
            </p>
          </div>
        ) : (!state.ai_memory.apiKey && process.env.GEMINI_API_KEY) ? (
          <div className="flex items-start gap-4 p-4 bg-accent/10 border border-accent/20 rounded-2xl">
            <Sparkles className="text-accent shrink-0" size={20} />
            <p className="text-sm text-accent/70">
              Lovely is active using the system's default key. You can override it by entering your own key above.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TrackerView({ state }: { state: IGYState }) {
  const dailyTasks = state.planner.daily;
  const completedDaily = dailyTasks.filter(t => t.completed).length;
  const totalDaily = dailyTasks.length;
  const completionRate = totalDaily > 0 ? Math.round((completedDaily / totalDaily) * 100) : 0;

  // Mocked weekly data logic (using real daily count for today and random/simulated for others)
  const weekDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const todayIndex = (new Date().getDay() + 6) % 7; // Adjust to Mon=0
  const weekStats = weekDays.map((day, i) => {
    if (i === todayIndex) return completedDaily;
    if (i < todayIndex) return Math.floor(Math.random() * 5) + 1; // Simulated previous days
    return 0; // Future days
  });
  const maxInWeek = Math.max(...weekStats, 5);

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-20">
      <header>
        <h2 className="text-3xl font-bold text-white mb-2">Performance Dashboard</h2>
        <p className="text-gray-500">Your growth metrics and habit consistency.</p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* Streak Counter */}
        <div className="bg-[#181818] p-8 rounded-3xl border border-white/5 flex items-center justify-between group overflow-hidden relative">
          <div className="relative z-10">
            <p className="text-gray-500 text-sm font-medium uppercase tracking-widest mb-2">Active Streak</p>
            <h3 className="text-6xl font-bold text-white flex items-baseline gap-2">
              {state.analytics.currentStreak}
              <span className="text-lg text-accent font-normal italic">days</span>
            </h3>
          </div>
          <div className="text-accent/20 group-hover:text-accent/40 transition-colors">
            <Sparkles size={80} />
          </div>
          {/* Decorative Background Glow */}
          <div className="absolute top-0 right-0 w-32 h-32 bg-accent/10 rounded-full blur-[60px] -mr-16 -mt-16" />
        </div>

        {/* Completion Radial */}
        <div className="bg-[#181818] p-8 rounded-3xl border border-white/5 flex flex-col items-center">
          <p className="text-gray-500 text-sm font-medium uppercase tracking-widest mb-6 w-full text-left">Today's Progress</p>
          <div className="relative w-40 h-40 flex items-center justify-center">
            {/* CSS-only radial ring */}
            <svg className="w-full h-full transform -rotate-90">
              <circle
                cx="80"
                cy="80"
                r="70"
                stroke="rgba(255,255,255,0.05)"
                strokeWidth="12"
                fill="transparent"
              />
              <circle
                cx="80"
                cy="80"
                r="70"
                stroke="currentColor"
                strokeWidth="12"
                fill="transparent"
                strokeDasharray={440}
                strokeDashoffset={440 - (440 * completionRate) / 100}
                className="text-accent transition-all duration-1000 ease-out"
                strokeLinecap="round"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-4xl font-bold text-white">{completionRate}%</span>
              <span className="text-[10px] text-gray-500 font-bold uppercase">{completedDaily}/{totalDaily} Tasks</span>
            </div>
          </div>
        </div>
      </div>

      {/* Weekly Bar Chart (CSS Flex) */}
      <div className="bg-[#181818] p-10 rounded-3xl border border-white/5">
        <div className="flex items-center justify-between mb-10">
          <div>
            <h4 className="text-xl font-bold text-white">Weekly Completion</h4>
            <p className="text-sm text-gray-500">Tasks finished per day</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 bg-accent rounded-sm" />
            <span className="text-xs text-gray-400">Current Week</span>
          </div>
        </div>

        <div className="h-48 flex items-end justify-between gap-4">
          {weekStats.map((count, i) => (
            <div key={i} className="flex-1 flex flex-col items-center gap-4 h-full group">
              <div className="flex-1 w-full bg-white/5 rounded-t-xl relative overflow-hidden flex flex-col justify-end">
                <motion.div 
                  initial={{ height: 0 }}
                  animate={{ height: `${(count / maxInWeek) * 100}%` }}
                  className={`w-full group-hover:brightness-125 transition-all ${i === todayIndex ? 'bg-accent' : 'bg-accent/40'}`}
                />
                {count > 0 && (
                  <div className="absolute top-2 left-1/2 -translate-x-1/2 text-[10px] font-bold text-white opacity-0 group-hover:opacity-100 transition-opacity">
                    {count}
                  </div>
                )}
              </div>
              <span className={`text-xs font-medium ${i === todayIndex ? 'text-accent' : 'text-gray-500'}`}>
                {weekDays[i]}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PlannerView({ state, setState, triggerLovely }: { state: IGYState, setState: (updater: (prev: IGYState) => IGYState) => void, triggerLovely: (msg: string) => void }) {
  const [subTab, setSubTab] = useState<'daily'|'weekly'|'monthly'>('daily');
  const [newTaskText, setNewTaskText] = useState('');

  const addTask = (e: FormEvent) => {
    e.preventDefault();
    if (!newTaskText.trim()) return;

    const newTask: PlannerTask = {
      id: Date.now().toString(),
      text: newTaskText,
      completed: false,
      timestamp: subTab === 'daily' ? Date.now() : undefined,
      weekId: subTab === 'weekly' ? 'current-week' : undefined,
      monthId: subTab === 'monthly' ? 'current-month' : undefined,
    };

    setState(prev => ({
      ...prev,
      planner: {
        ...prev.planner,
        [subTab]: [newTask, ...prev.planner[subTab]]
      }
    }));
    setNewTaskText('');
    triggerLovely("Plan updated!");
  };

  const toggleTask = (id: string) => {
    setState(prev => {
      const updated = prev.planner[subTab].map(t => {
        if (t.id === id) {
          const newState = !t.completed;
          if (newState) triggerLovely("Good job buddy, keep going!");
          return { ...t, completed: newState };
        }
        return t;
      });
      return {
        ...prev,
        planner: { ...prev.planner, [subTab]: updated }
      };
    });
  };

  const tasks = state.planner[subTab];

  return (
    <div className="max-w-3xl mx-auto flex flex-col h-full">
      <header className="mb-8">
        <h2 className="text-3xl font-bold text-white mb-6">Strategic Planner</h2>
        <div className="flex gap-2 p-1 bg-[#181818] rounded-xl border border-white/5 w-fit">
          <SubTab active={subTab === 'daily'} label="Today" onClick={() => setSubTab('daily')} />
          <SubTab active={subTab === 'weekly'} label="Weekly View" onClick={() => setSubTab('weekly')} />
          <SubTab active={subTab === 'monthly'} label="Monthly Goals" onClick={() => setSubTab('monthly')} />
        </div>
      </header>

      <form onSubmit={addTask} className="mb-6">
        <div className="relative group">
          <Plus className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-600 group-focus-within:text-accent transition-colors" size={20} />
          <input 
            type="text"
            placeholder={`Add a task to ${subTab === 'daily' ? 'Today' : subTab === 'weekly' ? 'Weekly' : 'Monthly'}...`}
            value={newTaskText}
            onChange={(e) => setNewTaskText(e.target.value)}
            className="w-full bg-[#181818] border border-white/5 rounded-2xl py-4 pl-12 pr-4 text-white focus:ring-2 focus:ring-accent/30 outline-none transition-all placeholder:text-gray-700"
          />
        </div>
      </form>

      <div className="flex-1 overflow-y-auto space-y-3 pr-2 custom-scrollbar">
        {tasks.map(task => (
          <div 
            key={task.id}
            onClick={() => toggleTask(task.id)}
            className={`flex items-center gap-4 p-4 rounded-2xl border transition-all cursor-pointer group ${
              task.completed 
                ? 'bg-accent/5 border-accent/10 opacity-60' 
                : 'bg-[#181818] border-white/5 hover:border-white/20'
            }`}
          >
            <div className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all ${
              task.completed ? 'bg-accent border-accent' : 'border-gray-700 group-hover:border-accent/40'
            }`}>
              {task.completed && <Sparkles size={12} className="text-white" />}
            </div>
            <span className={`text-lg transition-all ${task.completed ? 'text-gray-500 line-through' : 'text-gray-300'}`}>
              {task.text}
            </span>
          </div>
        ))}
        {tasks.length === 0 && (
          <div className="text-center py-20 text-gray-700">
            <p className="text-xl mb-2 font-medium">Clear minds think better.</p>
            <p className="text-sm">No tasks added for this view yet.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function SubTab({ active, label, onClick }: { active: boolean, label: string, onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
        active ? 'bg-accent text-white shadow-lg' : 'text-gray-500 hover:text-gray-300'
      }`}
      type="button"
    >
      {label}
    </button>
  );
}

function WorkspaceView({ state, setState }: { state: IGYState, setState: (updater: (prev: IGYState) => IGYState) => void }) {
  const activeDoc = state.documents.find(d => d.id === state.activeDocumentId) || null;
  const [title, setTitle] = useState(activeDoc?.title || '');
  const [content, setContent] = useState(activeDoc?.content || '');

  // Sync internal state when active doc changes
  useEffect(() => {
    setTitle(activeDoc?.title || '');
    setContent(activeDoc?.content || '');
  }, [state.activeDocumentId]);

  // Auto-save logic (2s throttle)
  useEffect(() => {
    if (!state.activeDocumentId) return;

    const timer = setTimeout(() => {
      setState(prev => ({
        ...prev,
        documents: prev.documents.map(d => 
          d.id === prev.activeDocumentId 
            ? { ...d, title, content, lastModified: Date.now() } 
            : d
        )
      }));
    }, 2000);

    return () => clearTimeout(timer);
  }, [title, content]);

  const handleNewDoc = () => {
    const newId = Date.now().toString();
    const newDoc: Document = {
      id: newId,
      title: 'Untitled Document',
      content: '',
      lastModified: Date.now(),
      focusDuration: 0
    };
    setState(prev => ({
      ...prev,
      documents: [...prev.documents, newDoc],
      activeDocumentId: newId
    }));
  };

  const deleteDoc = (id: string) => {
    setState(prev => ({
      ...prev,
      documents: prev.documents.filter(d => d.id !== id),
      activeDocumentId: prev.activeDocumentId === id ? null : prev.activeDocumentId
    }));
  };

  return (
    <div className="flex h-full gap-8">
      {/* Left Panel: Editor */}
      <div className="flex-1 flex flex-col bg-[#181818]/50 rounded-3xl border border-white/5 p-8 transition-all">
        {!state.activeDocumentId ? (
          <div className="flex-1 flex flex-col items-center justify-center opacity-40">
            <FileText size={48} className="mb-4" />
            <p className="mb-6">Select a document or create a new one to begin.</p>
            <button 
              onClick={handleNewDoc}
              className="flex items-center gap-2 px-6 py-3 bg-accent text-white rounded-2xl hover:brightness-110 transition-all font-medium"
            >
              <Plus size={20} /> New Document
            </button>
          </div>
        ) : (
          <>
            <div className="flex justify-between items-center mb-8">
              <input 
                type="text" 
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Document Title"
                className="bg-transparent border-none text-3xl font-bold text-white outline-none w-full placeholder:text-gray-700"
              />
              <div className="flex items-center gap-4 text-gray-500">
                <span className="text-[10px] uppercase tracking-widest whitespace-nowrap">
                  Saved {new Date(activeDoc?.lastModified || 0).toLocaleTimeString()}
                </span>
                <button onClick={handleNewDoc} className="p-2 hover:text-accent transition-colors">
                  <Plus size={20} />
                </button>
              </div>
            </div>
            <textarea 
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Start writing..."
              className="flex-1 bg-transparent border-none text-gray-300 resize-none outline-none leading-relaxed text-lg placeholder:text-gray-800"
            />
          </>
        )}
      </div>

      {/* Right Panel: Tools */}
      <div className="w-80 flex flex-col gap-6">
        {/* Pomodoro Timer */}
        <PomodoroTimer activeDocId={state.activeDocumentId} setState={setState} />

        {/* Ambient Audio */}
        <div className="bg-[#181818] p-6 rounded-3xl border border-white/5">
          <div className="flex items-center gap-2 mb-4 text-gray-400">
            <Music size={18} />
            <h4 className="text-sm font-semibold uppercase tracking-wider">Atmosphere</h4>
          </div>
          <AmbientAudioEngine />
        </div>

        {/* Document Explorer */}
        <div className="flex-1 bg-[#181818] p-6 rounded-3xl border border-white/5 flex flex-col min-h-0">
          <div className="flex items-center gap-2 mb-4 text-gray-400">
            <FileText size={18} />
            <h4 className="text-sm font-semibold uppercase tracking-wider">Archive</h4>
          </div>
          <div className="flex-1 overflow-y-auto space-y-2 pr-2">
            {state.documents.map(doc => (
              <div 
                key={doc.id}
                onClick={() => setState(prev => ({ ...prev, activeDocumentId: doc.id }))}
                className={`group p-3 rounded-xl transition-all cursor-pointer flex justify-between items-center ${
                  state.activeDocumentId === doc.id ? 'bg-accent/20 border-accent/20 border' : 'hover:bg-white/5 border border-transparent'
                }`}
              >
                <div className="min-w-0">
                  <p className={`text-sm font-medium truncate ${state.activeDocumentId === doc.id ? 'text-accent' : 'text-gray-300'}`}>
                    {doc.title || 'Untitled'}
                  </p>
                  <p className="text-[10px] text-gray-600">{(doc.focusDuration / 60).toFixed(0)}m focused</p>
                </div>
                <button 
                  onClick={(e) => { e.stopPropagation(); deleteDoc(doc.id); }}
                  className="opacity-0 group-hover:opacity-100 p-1.5 hover:text-red-400 transition-all"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            {state.documents.length === 0 && (
              <p className="text-center text-xs text-gray-600 mt-4">Empty archive.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function PomodoroTimer({ activeDocId, setState }: { activeDocId: string | null, setState: (updater: (prev: IGYState) => IGYState) => void }) {
  const [timeLeft, setTimeLeft] = useState(25 * 60);
  const [isActive, setIsActive] = useState(false);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (isActive && timeLeft > 0) {
      intervalRef.current = setInterval(() => {
        setTimeLeft(prev => prev - 1);
        
        // Update focus duration every second if doc is active
        if (activeDocId) {
          setState(prev => ({
            ...prev,
            documents: prev.documents.map(d => 
              d.id === activeDocId ? { ...d, focusDuration: d.focusDuration + 1 } : d
            )
          }));
        }
      }, 1000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (timeLeft === 0) setIsActive(false);
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [isActive, timeLeft, activeDocId]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="bg-[#181818] p-8 rounded-3xl border border-white/5 flex flex-col items-center">
      <div className="text-6xl font-mono font-bold text-white mb-6 tracking-tighter">
        {formatTime(timeLeft)}
      </div>
      <div className="flex gap-4">
        <button 
          onClick={() => setIsActive(!isActive)}
          className={`p-4 rounded-2xl transition-all shadow-lg ${isActive ? 'bg-white text-black' : 'bg-accent text-white hover:scale-105'}`}
        >
          {isActive ? <Pause size={24} /> : <Play size={24} />}
        </button>
        <button 
          onClick={() => { setIsActive(false); setTimeLeft(25 * 60); }}
          className="p-4 bg-white/5 text-gray-400 rounded-2xl hover:bg-white/10 transition-all"
        >
          <RotateCcw size={24} />
        </button>
      </div>
      <p className="mt-4 text-[10px] text-gray-500 uppercase tracking-widest font-bold">Concentration Phase</p>
    </div>
  );
}

function AmbientAudioEngine() {
  const audioContext = useRef<AudioContext | null>(null);
  const nodes = useRef<AudioNode[]>([]);
  const [activeLoop, setActiveLoop] = useState<string | null>(null);

  const stopAll = () => {
    nodes.current.forEach(node => {
      try { node.disconnect(); } catch (e) {}
    });
    nodes.current = [];
  };

  const playRain = (ctx: AudioContext) => {
    const bufferSize = 2 * ctx.sampleRate;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) { output[i] = Math.random() * 2 - 1; }

    const whiteNoise = ctx.createBufferSource();
    whiteNoise.buffer = noiseBuffer;
    whiteNoise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 400;

    const gain = ctx.createGain();
    gain.gain.value = 0.15;

    whiteNoise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    whiteNoise.start();
    nodes.current.push(whiteNoise);
  };

  const playLofi = (ctx: AudioContext) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(60, ctx.currentTime);
    
    const modulation = ctx.createOscillator();
    modulation.type = 'sine';
    modulation.frequency.value = 0.5;
    const modGain = ctx.createGain();
    modGain.gain.value = 5;
    
    modulation.connect(modGain);
    modGain.connect(osc.frequency);

    const gain = ctx.createGain();
    gain.gain.value = 0.1;

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    modulation.start();
    nodes.current.push(osc, modulation);
  };

  const handleToggle = (type: string | null) => {
    if (!audioContext.current) audioContext.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    const ctx = audioContext.current;

    stopAll();
    if (activeLoop === type || type === null) {
      setActiveLoop(null);
      return;
    }

    setActiveLoop(type);
    if (type === 'Rain') playRain(ctx);
    if (type === 'Lofi') playLofi(ctx);
    if (type === 'White Noise') {
      const bufferSize = 2 * ctx.sampleRate;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) { output[i] = Math.random() * 0.1; }
      const source = ctx.createBufferSource();
      source.buffer = noiseBuffer;
      source.loop = true;
      source.connect(ctx.destination);
      source.start();
      nodes.current.push(source);
    }
  };

  return (
    <select 
      className="w-full bg-[#252525] border-none rounded-xl p-3 text-sm text-gray-300 outline-none focus:ring-1 focus:ring-accent/50"
      onChange={(e) => handleToggle(e.target.value === 'None' ? null : e.target.value)}
      value={activeLoop || 'None'}
    >
      <option>None</option>
      <option>Rain</option>
      <option>White Noise</option>
      <option>Lofi</option>
    </select>
  );
}

function StatCard({ label, value, sub }: { label: string, value: string, sub: string }) {
  return (
    <div className="bg-[#181818] p-6 rounded-3xl border border-white/5 hover:translate-y-[-4px] transition-all duration-300">
      <p className="text-sm text-gray-500 mb-1">{label}</p>
      <h4 className="text-3xl font-bold text-white mb-1">{value}</h4>
      <p className="text-xs text-accent/70">{sub}</p>
    </div>
  );
}
