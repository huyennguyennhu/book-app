"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Cloud,
  FileText,
  HardDrive,
  Keyboard,
  Loader2,
  PenTool,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import {
  DEFAULT_CANVAS_DATA,
  type StudyNote,
  type StudyNoteMode,
} from "@/types/note";
import { generateId, getStorageMode } from "@/lib/storage";
import {
  deleteStudyNote,
  listStudyNotes,
  upsertStudyNote,
} from "@/lib/noteStorage";
import TypedNoteEditor from "./TypedNoteEditor";
import DrawingNoteCanvas from "./DrawingNoteCanvas";

export default function NotesWorkspace() {
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | StudyNoteMode>("all");
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("local");
  const [mobileShowEditor, setMobileShowEditor] = useState(false);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadNotes = useCallback(async () => {
    try {
      setLoading(true);
      setStorageMode(getStorageMode());
      const data = await listStudyNotes();
      setNotes(data);
      if (data.length > 0) {
        setActiveId((prev) => prev ?? data[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotes();
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [loadNotes]);

  const persistNote = useCallback(async (note: StudyNote) => {
    try {
      setSaving(true);
      const saved = await upsertStudyNote(note);
      setNotes((prev) =>
        prev.map((n) => (n.id === saved.id ? saved : n))
      );
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1500);
    } finally {
      setSaving(false);
    }
  }, []);

  const handleNoteChange = (updated: StudyNote) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === updated.id ? updated : n))
    );
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void persistNote(updated);
    }, 600);
  };

  const handleCreateNote = async (mode: StudyNoteMode) => {
    const now = new Date().toISOString();
    const created: StudyNote = {
      id: generateId(),
      title: mode === "canvas" ? "Bảng vẽ mới" : "Ghi chú bài học mới",
      folder: "Bài học",
      mode,
      content: "",
      images: [],
      canvasData: {
        ...DEFAULT_CANVAS_DATA,
        strokes: [],
        images: [],
      },
      createdAt: now,
      updatedAt: now,
    };
    const saved = await upsertStudyNote(created);
    setNotes((prev) => [saved, ...prev]);
    setActiveId(saved.id);
    setMobileShowEditor(true);
  };

  const handleDeleteNote = async (note: StudyNote) => {
    if (!window.confirm(`Xoá ghi chú "${note.title}"?`)) return;
    await deleteStudyNote(note.id);
    setNotes((prev) => {
      const next = prev.filter((n) => n.id !== note.id);
      if (activeId === note.id) {
        setActiveId(next[0]?.id ?? null);
        setMobileShowEditor(false);
      }
      return next;
    });
  };

  const filteredNotes = notes.filter((n) => {
    if (filterMode !== "all" && n.mode !== filterMode) return false;
    if (
      search.trim() &&
      !n.title.toLowerCase().includes(search.toLowerCase()) &&
      !n.folder.toLowerCase().includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const activeNote = notes.find((n) => n.id === activeId) ?? null;

  return (
    <div className="flex-1 flex flex-col h-[calc(100dvh-3.5rem)] md:h-screen overflow-hidden">
      {/* Top Header */}
      <header className="h-14 sm:h-16 border-b border-stone-200 bg-white/90 backdrop-blur px-3 sm:px-6 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {mobileShowEditor && activeNote && (
            <button
              type="button"
              onClick={() => setMobileShowEditor(false)}
              className="md:hidden p-1.5 rounded-lg text-stone-600 hover:bg-stone-100"
              title="Danh sách ghi chú"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="font-semibold text-sm sm:text-base text-stone-900 truncate">
              Sổ tay ghi chép
            </h1>
            <p className="hidden sm:block text-xs text-stone-500">
              Ghi chú bài học bằng bàn phím hoặc viết vẽ kiểu iPad
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium border ${
              storageMode === "supabase"
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-stone-100 text-stone-700 border-stone-200"
            }`}
          >
            {storageMode === "supabase" ? (
              <>
                <Cloud className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Supabase Cloud</span>
              </>
            ) : (
              <>
                <HardDrive className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Local</span>
              </>
            )}
          </span>

          <button
            type="button"
            onClick={() => void handleCreateNote("text")}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <Keyboard className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Gõ phím</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCreateNote("canvas")}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <PenTool className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Vẽ iPad</span>
          </button>
        </div>
      </header>

      {/* Split Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Notes List */}
        <div
          className={`${
            mobileShowEditor ? "hidden md:flex" : "flex"
          } w-full md:w-72 lg:w-80 border-r border-stone-200 bg-white flex-col shrink-0`}
        >
          <div className="p-3 border-b border-stone-200 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm ghi chú, chủ đề..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-stone-200 bg-stone-50 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="grid grid-cols-3 gap-1 bg-stone-100 p-0.5 rounded-lg text-[11px] font-medium">
              {(
                [
                  { id: "all", label: "Tất cả" },
                  { id: "text", label: "Gõ phím" },
                  { id: "canvas", label: "Vẽ iPad" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`py-1 rounded-md cursor-pointer transition ${
                    filterMode === tab.id
                      ? "bg-white text-amber-800 shadow-2xs"
                      : "text-stone-600"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {loading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-stone-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                Đang tải ghi chú...
              </div>
            ) : filteredNotes.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs text-stone-500 space-y-2">
                <FileText className="w-8 h-8 text-stone-300 mx-auto" />
                <p>Chưa có ghi chú nào.</p>
                <p className="text-[11px] text-stone-400">
                  Bấm <strong>+ Gõ phím</strong> hoặc{" "}
                  <strong>+ Vẽ iPad</strong> ở góc trên để tạo trang ghi chú mới.
                </p>
              </div>
            ) : (
              filteredNotes.map((n) => {
                const isSelected = n.id === activeId;
                return (
                  <div
                    key={n.id}
                    onClick={() => {
                      setActiveId(n.id);
                      setMobileShowEditor(true);
                    }}
                    className={`group rounded-xl border p-3 cursor-pointer transition space-y-1.5 ${
                      isSelected
                        ? "border-amber-400 bg-amber-50/70 shadow-2xs"
                        : "border-stone-200 bg-white hover:border-amber-300"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {n.mode === "canvas" ? (
                          <PenTool className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        ) : (
                          <Keyboard className="w-3.5 h-3.5 text-stone-600 shrink-0" />
                        )}
                        <p className="text-xs font-semibold text-stone-900 truncate">
                          {n.title || "Không có tiêu đề"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteNote(n);
                        }}
                        className="p-1 rounded-md text-stone-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
                        title="Xoá ghi chú"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-stone-500">
                      <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-600">
                        {n.folder || "Chung"}
                      </span>
                      <span>
                        {n.mode === "canvas" ? "Vẽ iPad" : "Gõ phím"}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Note Editor / Drawing Board */}
        <div
          className={`${
            mobileShowEditor ? "flex" : "hidden md:flex"
          } flex-1 min-w-0 flex-col bg-[#faf8f5] p-3 sm:p-5 overflow-hidden gap-3`}
        >
          {activeNote ? (
            <>
              {/* Note Metadata Bar */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                  <input
                    type="text"
                    value={activeNote.title}
                    onChange={(e) =>
                      handleNoteChange({ ...activeNote, title: e.target.value })
                    }
                    placeholder="Tiêu đề bài học..."
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border border-stone-200 bg-white text-sm sm:text-base font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <input
                    type="text"
                    value={activeNote.folder}
                    onChange={(e) =>
                      handleNoteChange({
                        ...activeNote,
                        folder: e.target.value,
                      })
                    }
                    placeholder="Chủ đề..."
                    className="w-24 sm:w-32 px-2.5 py-1.5 rounded-xl border border-stone-200 bg-white text-xs text-stone-700 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div className="flex items-center gap-2 text-xs text-stone-500">
                  {saving ? (
                    <span className="inline-flex items-center gap-1 text-amber-700">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Đang lưu...
                    </span>
                  ) : savedNotice ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <Check className="w-3.5 h-3.5" />
                      Đã lưu
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void persistNote(activeNote)}
                      className="px-2.5 py-1 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 cursor-pointer"
                    >
                      Lưu ngay
                    </button>
                  )}
                </div>
              </div>

              {/* Active Editor Mode */}
              {activeNote.mode === "canvas" ? (
                <DrawingNoteCanvas
                  note={activeNote}
                  onChange={handleNoteChange}
                />
              ) : (
                <TypedNoteEditor
                  note={activeNote}
                  onChange={handleNoteChange}
                />
              )}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-stone-500 space-y-3">
              <PenTool className="w-10 h-10 text-stone-300" />
              <p className="text-sm font-medium text-stone-700">
                Chọn một ghi chú bên trái hoặc tạo ghi chú mới
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCreateNote("text")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-900 text-white text-xs font-medium cursor-pointer"
                >
                  <Keyboard className="w-4 h-4" />
                  Tạo Note Gõ phím
                </button>
                <button
                  type="button"
                  onClick={() => void handleCreateNote("canvas")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-700 text-white text-xs font-medium cursor-pointer"
                >
                  <PenTool className="w-4 h-4" />
                  Tạo Bảng Vẽ iPad
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
