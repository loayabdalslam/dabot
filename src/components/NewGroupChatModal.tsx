import React, { useState } from "react";
import { Check, Hash, Sparkles, Users, X } from "lucide-react";
import type { Bot, Channel } from "../types/dabot";
import { BotMark } from "./BotMark";
import { BrandIcon, detectModelBrand } from "./BrandIcons";

interface NewGroupChatModalProps {
  language: "en" | "ar";
  initialChannel: Channel | null;
  bots: Bot[];
  onClose: () => void;
  onSave: (
    body: { name: string; topic: string; botIds: string[]; initialRoundtableTopic?: string },
    existingId?: string
  ) => Promise<void>;
}

export const NewGroupChatModal: React.FC<NewGroupChatModalProps> = ({
  language,
  initialChannel,
  bots,
  onClose,
  onSave,
}) => {
  const isAr = language === "ar";
  const [name, setName] = useState(initialChannel?.name || "");
  const [topic, setTopic] = useState(initialChannel?.topic || "");
  const [selectedBotIds, setSelectedBotIds] = useState<string[]>(
    initialChannel?.botIds?.length ? initialChannel.botIds : bots.slice(0, 3).map((b) => b.id)
  );
  const [startTopic, setStartTopic] = useState("");
  const [saving, setSaving] = useState(false);

  const toggleBot = (id: string) => {
    setSelectedBotIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || selectedBotIds.length === 0) return;
    setSaving(true);
    try {
      await onSave(
        {
          name: name.trim(),
          topic: topic.trim() || (isAr ? "غرفة عمل وتنسيق بين الأجينتس" : "Multi-agent collaboration room"),
          botIds: selectedBotIds,
          initialRoundtableTopic: startTopic.trim() || undefined,
        },
        initialChannel?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--bg-subtle)]">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold">
                {initialChannel
                  ? isAr
                    ? `تعديل المجموعة #${initialChannel.name}`
                    : `Edit Group Chat #${initialChannel.name}`
                  : isAr
                  ? "إنشاء Group Chat للأجينتس"
                  : "Create Multi-Agent Group Chat"}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {isAr
                  ? "اختر البوتات المشاركة ليتناقشوا وينسقوا المهام معاً"
                  : "Pick the AI teammates who will collaborate inside this room."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-3.5 text-xs">
          <div>
            <label className="mb-1 block font-medium text-[var(--text-secondary)]">
              {isAr ? "اسم المجموعة" : "Group Name"}
            </label>
            <div className="relative">
              <Hash className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isAr ? "مثال: executive-war-room" : "e.g. executive-war-room"}
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-2 pl-8 pr-3 outline-none focus:border-[var(--text-primary)]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-medium text-[var(--text-secondary)]">
              {isAr ? "الهدف / الموضوع" : "Topic / Goal"}
            </label>
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={isAr ? "تنسيق المبيعات والمنتج وتوزيع المهام" : "Coordinate product, sales, and CEO priorities"}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none focus:border-[var(--text-primary)]"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-medium text-[var(--text-secondary)]">
              {isAr
                ? `اختر الأجينتس المشاركين (${selectedBotIds.length})`
                : `Select Participating Agents (${selectedBotIds.length})`}
            </label>
            <div className="grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
              {bots.map((b) => {
                const picked = selectedBotIds.includes(b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => toggleBot(b.id)}
                    className={`flex items-center gap-2 rounded-2xl border p-2.5 text-left transition ${
                      picked
                        ? "border-[var(--text-primary)] bg-[var(--bg-subtle)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]/50"
                    }`}
                  >
                    <BotMark shape={b.shape} color={b.color} size={28} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{b.name}</div>
                      <div className="flex items-center gap-1 truncate text-[10px] text-[var(--text-secondary)]">
                        <BrandIcon brand={detectModelBrand(b.model)} size={12} />
                        <span className="truncate font-mono">{b.model}</span>
                      </div>
                    </div>
                    {picked && <Check className="h-4 w-4 shrink-0 text-emerald-500" />}
                  </button>
                );
              })}
            </div>
          </div>

          {!initialChannel && (
            <div>
              <label className="mb-1 flex items-center gap-1 font-medium text-[var(--text-secondary)]">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                <span>
                  {isAr ? "ابدأ نقاشاً تلقائياً بين البوتات فوراً (اختياري)" : "Kick off an immediate Bot Roundtable (optional)"}
                </span>
              </label>
              <input
                value={startTopic}
                onChange={(e) => setStartTopic(e.target.value)}
                placeholder={
                  isAr
                    ? "مثال: وضع خطة عمل هذا الأسبوع وتوزيع المهام"
                    : "e.g. Plan this week's top 3 company deliverables"
                }
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none focus:border-[var(--text-primary)]"
              />
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[var(--border-hairline)] px-4 py-1.5 text-xs font-medium"
          >
            {isAr ? "إلغاء" : "Cancel"}
          </button>
          <button
            type="submit"
            disabled={saving || !name.trim() || selectedBotIds.length === 0}
            className="rounded-full bg-[var(--text-primary)] px-5 py-1.5 text-xs font-semibold text-[var(--bg-surface)] disabled:opacity-40"
          >
            {saving
              ? isAr
                ? "جارٍ الحفظ..."
                : "Saving..."
              : initialChannel
              ? isAr
                ? "حفظ التعديلات"
                : "Save Group"
              : isAr
              ? "إنشاء المجموعة"
              : "Create Group Chat"}
          </button>
        </div>
      </form>
    </div>
  );
};
