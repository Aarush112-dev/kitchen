import { useEffect, useRef, useState } from 'react';
import { Loader2, Send, Trash2, Plus } from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { apiAssistantChat } from '../lib/api';
import type { ChatMessage } from '../types';

const DEFAULT_SUGGESTIONS = [
  'What can I cook tonight?',
  'I only have 20 minutes.',
  'What can I make with spinach, tomatoes, and pasta?',
  "I didn't really like spicy dinners this week.",
];

export function AssistantPage() {
  const {
    state,
    activeMember,
    effectiveProfile,
    activeMealPlan,
    appendChatMessage,
    clearChatHistory,
    addMemoryNotes,
    updateProfile,
    pendingAssistantPrompt,
    setPendingAssistantPrompt,
    pushToast,
  } = usePantry();

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [followUps, setFollowUps] = useState<string[]>(DEFAULT_SUGGESTIONS);
  const [newMemory, setNewMemory] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = {
      id: `msg-u-${Date.now().toString(36)}`,
      role: 'user',
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    appendChatMessage(userMsg);
    setInput('');
    setSending(true);

    try {
      const history = [...state.messages, userMsg].map((m) => ({ role: m.role, text: m.text }));
      const res = await apiAssistantChat({
        messages: history,
        inventory: state.inventory,
        profile: effectiveProfile,
        mealPlan: activeMealPlan,
        feedback: state.feedback,
      });

      const assistantMsg: ChatMessage = {
        id: `msg-a-${Date.now().toString(36)}`,
        role: 'assistant',
        text: res.reply,
        memoryUpdates: res.memoryUpdates,
        createdAt: new Date().toISOString(),
      };
      appendChatMessage(assistantMsg);

      if (res.memoryUpdates.length > 0) {
        addMemoryNotes(res.memoryUpdates);
        pushToast({
          title: 'Preference remembered',
          description: res.memoryUpdates[0],
          tone: 'info',
        });
      }
      if (res.suggestedFollowUps.length > 0) {
        setFollowUps(res.suggestedFollowUps);
      }
    } catch (err) {
      pushToast({
        title: 'Assistant unavailable',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (pendingAssistantPrompt) {
      const prompt = pendingAssistantPrompt;
      setPendingAssistantPrompt(null);
      void sendMessage(prompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAssistantPrompt]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state.messages.length, sending]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Conversation Column */}
      <section className="lg:col-span-8 rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] flex flex-col min-h-[68vh] max-h-[82vh]">
        <div className="flex items-center justify-between border-b border-[#e5ede0] px-6 py-4">
          <div>
            <h1 className="font-display text-2xl font-semibold text-[#1d1a39]">Kitchen Assistant</h1>
            <p className="text-xs text-[#56526d]">
              Advising {activeMember ? `${activeMember.name}'s profile` : 'Shared Family'} · knows {state.inventory.length} kitchen items, {activeMealPlan.length} planned meals, and family memory.
            </p>
          </div>
          <button
            onClick={clearChatHistory}
            className="text-xs font-medium text-[#56526d] hover:text-[#1d1a39] px-2 py-1"
          >
            New chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          {state.messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-[#2e5e3e] text-white'
                    : 'bg-[#f2f6ec] text-[#1d1a39] border border-[#e5ede0]'
                }`}
              >
                {msg.text}
              </div>
              {msg.memoryUpdates && msg.memoryUpdates.length > 0 && (
                <p className="mt-1.5 text-[11px] font-medium text-[#8a5a10] px-1">
                  Remembered: {msg.memoryUpdates.join(' · ')}
                </p>
              )}
            </div>
          ))}
          {sending && (
            <div className="flex items-center gap-2 text-sm text-[#56526d] px-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#2e5e3e]" />
              Thinking through your fridge and preferences...
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <div className="border-t border-[#e5ede0] p-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {followUps.slice(0, 4).map((prompt) => (
              <button
                key={prompt}
                disabled={sending}
                onClick={() => sendMessage(prompt)}
                className="rounded-lg bg-[#e5ede0] px-2.5 py-1.5 text-xs font-medium text-[#1d1a39] hover:bg-[#d7e1ce] transition-colors disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') sendMessage(input);
              }}
              placeholder="Ask what to cook, adapt a recipe, or share what you disliked..."
              className="flex-1 h-11 rounded-xl border border-[#d7e1ce] bg-white px-4 text-sm text-[#1d1a39]"
            />
            <button
              disabled={sending || !input.trim()}
              onClick={() => sendMessage(input)}
              className="h-11 inline-flex items-center gap-2 rounded-xl bg-[#1d1a39] px-5 text-sm font-medium text-white hover:bg-[#2c2854] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </div>
        </div>
      </section>

      {/* Persistent Memory Sidebar */}
      <aside className="lg:col-span-4 rounded-2xl bg-[#fcfbf6] border border-[#d7e1ce] p-5 space-y-5">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#1d1a39]">What I Remember</h2>
          <p className="text-xs text-[#56526d] mt-0.5">
            Saved automatically across refreshes and used in every suggestion.
          </p>
        </div>

        <div className="space-y-2 text-xs text-[#56526d] border-b border-[#e5ede0] pb-4">
          <p><strong className="text-[#1d1a39]">Active profile:</strong> {activeMember ? `${activeMember.name} (${activeMember.role})` : 'Shared Family'}</p>
          {effectiveProfile.nutritionGoals && (
            <p>
              <strong className="text-[#1d1a39]">Goal:</strong>{' '}
              {[
                effectiveProfile.nutritionGoals.archetypeLabel,
                effectiveProfile.nutritionGoals.dailyProteinGrams ? `${effectiveProfile.nutritionGoals.dailyProteinGrams}g protein` : null,
                effectiveProfile.nutritionGoals.dailyFiberGrams ? `${effectiveProfile.nutritionGoals.dailyFiberGrams}g fibre` : null,
                effectiveProfile.nutritionGoals.dailyCalories ? `${effectiveProfile.nutritionGoals.dailyCalories} kcal` : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'No targets set'}
            </p>
          )}
          <p><strong className="text-[#1d1a39]">Household:</strong> {state.profile.householdSize} people · {state.profile.skillLevel}</p>
          <p><strong className="text-[#1d1a39]">Allergies:</strong> {effectiveProfile.allergies.join(', ') || 'None'}</p>
          <p><strong className="text-[#1d1a39]">Dietary:</strong> {effectiveProfile.dietary.join(', ') || 'Balanced'}</p>
          <p><strong className="text-[#1d1a39]">Dislikes:</strong> {effectiveProfile.dislikes.join(', ') || 'None'}</p>
          <p><strong className="text-[#1d1a39]">Cuisines:</strong> {effectiveProfile.favoriteCuisines.join(', ') || 'Any'}</p>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#56526d]">Learned notes ({state.profile.memoryNotes.length})</p>
          <ul className="space-y-2">
            {state.profile.memoryNotes.map((note, idx) => (
              <li key={idx} className="flex items-start justify-between gap-2 rounded-lg bg-[#f2f6ec] px-3 py-2 text-xs text-[#1d1a39]">
                <span className="leading-snug">{note}</span>
                <button
                  onClick={() =>
                    updateProfile({
                      memoryNotes: state.profile.memoryNotes.filter((_, i) => i !== idx),
                    })
                  }
                  aria-label="Forget memory note"
                  className="text-[#78748f] hover:text-[#a33226] shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newMemory.trim()) return;
              addMemoryNotes([newMemory.trim()]);
              setNewMemory('');
            }}
            className="flex gap-2 pt-2"
          >
            <input
              type="text"
              value={newMemory}
              onChange={(e) => setNewMemory(e.target.value)}
              placeholder="Add a note..."
              className="flex-1 h-9 rounded-lg border border-[#d7e1ce] bg-white px-3 text-xs"
            />
            <button
              type="submit"
              aria-label="Add memory note"
              className="h-9 px-3 rounded-lg bg-[#2e5e3e] text-white hover:bg-[#234930]"
            >
              <Plus className="h-4 w-4" />
            </button>
          </form>
        </div>
      </aside>
    </div>
  );
}
