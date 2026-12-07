import React, { useState } from "react";
import { Building2, Trash2, X } from "lucide-react";
import type { Company } from "../types/dabot";

interface CompanyModalProps {
  initialCompany: Company | null;
  canDelete: boolean;
  onClose: () => void;
  onSave: (body: { name: string; industry: string; website: string; color: string; description: string }, existingId?: string) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

const COLORS = ["#0A0A0A", "#0F766E", "#2563EB", "#6E56CF", "#EC4899", "#EA580C"];

export const CompanyModal: React.FC<CompanyModalProps> = ({
  initialCompany,
  canDelete,
  onClose,
  onSave,
  onDelete,
}) => {
  const [name, setName] = useState(initialCompany?.name || "");
  const [industry, setIndustry] = useState(initialCompany?.industry || "");
  const [website, setWebsite] = useState(initialCompany?.website || "");
  const [color, setColor] = useState(initialCompany?.color || "#0A0A0A");
  const [description, setDescription] = useState(initialCompany?.description || "");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onSave(
      {
        name: name.trim(),
        industry: industry.trim(),
        website: website.trim(),
        color,
        description: description.trim(),
      },
      initialCompany?.id
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md rounded-3xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: color }}
            >
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold">
                {initialCompany ? `Edit ${initialCompany.name}` : "Add New Company"}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Each company gets isolated Bots, Tasks, CRM, and Vault.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 hover:bg-[var(--bg-subtle)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-[var(--text-secondary)]">Company Name *</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Venture Labs"
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-medium text-[var(--text-secondary)]">Industry</label>
              <input
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                placeholder="SaaS, Retail..."
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-[var(--text-secondary)]">Website</label>
              <input
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium text-[var(--text-secondary)]">Color</label>
            <div className="flex gap-2">
              {COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setColor(c)}
                  className={`h-6 w-6 rounded-full ${color === c ? "ring-2 ring-[var(--text-primary)] ring-offset-2" : ""}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>
          <div>
            <label className="mb-1 block font-medium text-[var(--text-secondary)]">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 outline-none"
            />
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-[var(--border-hairline)] pt-4">
          {initialCompany && canDelete && onDelete ? (
            <button
              type="button"
              onClick={async () => {
                await onDelete(initialCompany.id);
                onClose();
              }}
              className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          ) : (
            <div />
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[var(--border-hairline)] px-4 py-1.5 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-full bg-[var(--text-primary)] px-4 py-1.5 text-xs font-medium text-[var(--bg-surface)]"
            >
              {initialCompany ? "Save" : "Create Company"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
