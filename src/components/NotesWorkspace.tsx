"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Edit3,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Keyboard,
  Loader2,
  PenTool,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  DEFAULT_CANVAS_DATA,
  type NoteFolder,
  type StudyNote,
  type StudyNoteMode,
} from "@/types/note";
import { generateId, getStorageMode } from "@/lib/storage";
import {
  createNoteFolder,
  deleteNoteFolder,
  deleteStudyNote,
  listNoteFolders,
  listStudyNotes,
  renameNoteFolder,
  upsertStudyNote,
} from "@/lib/noteStorage";
import TypedNoteEditor from "./TypedNoteEditor";
import DrawingNoteCanvas from "./DrawingNoteCanvas";

export default function NotesWorkspace() {
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [folders, setFolders] = useState<NoteFolder[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    new Set()
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | StudyNoteMode>("all");
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("local");
  const [mobileShowEditor, setMobileShowEditor] = useState(false);

  // Create Folder Modal state
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderParentId, setNewFolderParentId] = useState<string>("");

  // Rename folder inline state
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState("");

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setStorageMode(getStorageMode());
      const [notesData, foldersData] = await Promise.all([
        listStudyNotes(),
        listNoteFolders(),
      ]);
      setNotes(notesData);
      setFolders(foldersData);
      // Expand all parent folders by default
      setExpandedFolders(
        new Set(foldersData.filter((f) => f.parentId === null).map((f) => f.id))
      );
      if (notesData.length > 0) {
        setActiveId((prev) => prev ?? notesData[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [loadData]);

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

  const handleCreateNote = async (
    mode: StudyNoteMode,
    folderOverride?: string
  ) => {
    const targetFolder = folderOverride ?? selectedFolder ?? "Chung";
    const now = new Date().toISOString();
    const created: StudyNote = {
      id: generateId(),
      title: mode === "canvas" ? "Bảng vẽ mới" : "Ghi chú mới",
      folder: targetFolder,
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
    if (folderOverride) {
      setSelectedFolder(folderOverride);
    }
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

  const openCreateFolderModal = (presetParentId?: string | null) => {
    const currentFolderObj = selectedFolder
      ? folders.find((f) => f.name === selectedFolder)
      : null;
    const defaultParent =
      presetParentId !== undefined
        ? presetParentId ?? ""
        : currentFolderObj?.id ?? "";
    setNewFolderName("");
    setNewFolderParentId(defaultParent);
    setFolderModalOpen(true);
  };

  const handleCreateFolder = async () => {
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    const existing = folders.find(
      (f) => f.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
      setSelectedFolder(existing.name);
      setFolderModalOpen(false);
      setNewFolderName("");
      return;
    }
    const parentId = newFolderParentId || null;
    const created = await createNoteFolder(trimmed, parentId);
    setFolders((prev) =>
      [...prev, created].sort((a, b) => a.name.localeCompare(b.name))
    );
    if (parentId) {
      setExpandedFolders((prev) => new Set([...prev, parentId]));
    }
    setSelectedFolder(created.name);
    setFolderModalOpen(false);
    setNewFolderName("");
  };

  const handleRenameFolder = async (folder: NoteFolder) => {
    const trimmed = editingFolderName.trim();
    if (!trimmed || trimmed === folder.name) {
      setEditingFolderId(null);
      return;
    }
    const updated = await renameNoteFolder(folder, trimmed);
    setFolders((prev) =>
      prev
        .map((f) => (f.id === updated.id ? updated : f))
        .sort((a, b) => a.name.localeCompare(b.name))
    );
    setNotes((prev) =>
      prev.map((n) =>
        n.folder === folder.name ? { ...n, folder: updated.name } : n
      )
    );
    if (selectedFolder === folder.name) {
      setSelectedFolder(updated.name);
    }
    setEditingFolderId(null);
  };

  const handleDeleteFolder = async (folder: NoteFolder) => {
    if (
      !window.confirm(
        `Xoá folder "${folder.name}"? Các ghi chú bên trong sẽ được chuyển về "Chung".`
      )
    ) {
      return;
    }
    await deleteNoteFolder(folder);
    setFolders((prev) =>
      prev
        .filter((f) => f.id !== folder.id)
        .map((f) => (f.parentId === folder.id ? { ...f, parentId: null } : f))
    );
    setNotes((prev) =>
      prev.map((n) =>
        n.folder === folder.name ? { ...n, folder: "Chung" } : n
      )
    );
    if (selectedFolder === folder.name) {
      setSelectedFolder(null);
    }
  };

  // All folder names available in dropdown
  const folderOptions = useMemo(() => {
    const set = new Set<string>(["Chung"]);
    folders.forEach((f) => set.add(f.name));
    notes.forEach((n) => {
      if (n.folder) set.add(n.folder);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [folders, notes]);

  const filteredNotes = notes.filter((n) => {
    if (selectedFolder !== null && (n.folder || "Chung") !== selectedFolder) {
      return false;
    }
    if (filterMode !== "all" && n.mode !== filterMode) return false;
    if (
      search.trim() &&
      !n.title.toLowerCase().includes(search.toLowerCase()) &&
      !(n.folder || "").toLowerCase().includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const activeNote = notes.find((n) => n.id === activeId) ?? null;

  const renderFolderTree = (
    parentId: string | null,
    depth = 0
  ): React.ReactNode => {
    const children = folders.filter((f) => (f.parentId ?? null) === parentId);
    if (children.length === 0) return null;

    return children.map((folder) => {
      const hasChildren = folders.some((f) => f.parentId === folder.id);
      const isExpanded = expandedFolders.has(folder.id);
      const count = notes.filter(
        (n) => (n.folder || "Chung") === folder.name
      ).length;
      const isSelected = selectedFolder === folder.name;
      const isRenaming = editingFolderId === folder.id;

      return (
        <div key={folder.id}>
          {isRenaming ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleRenameFolder(folder);
              }}
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
              className="flex items-center gap-1 py-0.5 pr-1"
            >
              <input
                type="text"
                value={editingFolderName}
                onChange={(e) => setEditingFolderName(e.target.value)}
                autoFocus
                className="flex-1 min-w-0 px-2 py-1 rounded-md border border-amber-300 bg-white text-xs"
              />
              <button
                type="submit"
                className="p-1 rounded bg-amber-700 text-white cursor-pointer"
              >
                <Check className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setEditingFolderId(null)}
                className="p-1 rounded text-stone-500 hover:bg-stone-200 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </form>
          ) : (
            <div
              onClick={() => setSelectedFolder(folder.name)}
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
              className={`group flex items-center justify-between pr-2 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                isSelected
                  ? "bg-amber-100/80 text-amber-900"
                  : "text-stone-700 hover:bg-stone-100"
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                {hasChildren ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpandedFolders((prev) => {
                        const next = new Set(prev);
                        if (next.has(folder.id)) next.delete(folder.id);
                        else next.add(folder.id);
                        return next;
                      });
                    }}
                    className="p-0.5 rounded hover:bg-stone-200/70 text-stone-500 shrink-0 cursor-pointer"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-3 h-3" />
                    ) : (
                      <ChevronRight className="w-3 h-3" />
                    )}
                  </button>
                ) : (
                  <span className="w-4 shrink-0" />
                )}

                {isSelected ? (
                  <FolderOpen className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                ) : (
                  <Folder className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                )}
                <span className="truncate">{folder.name}</span>
              </span>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleCreateNote("text", folder.name);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white text-amber-700 cursor-pointer transition"
                  title={`Tạo ghi chú trong "${folder.name}"`}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openCreateFolderModal(folder.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white text-amber-700 cursor-pointer transition"
                  title={`Tạo folder con trong "${folder.name}"`}
                >
                  <FolderPlus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingFolderId(folder.id);
                    setEditingFolderName(folder.name);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white text-stone-500 cursor-pointer transition"
                  title="Đổi tên folder"
                >
                  <Edit3 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleDeleteFolder(folder);
                  }}
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white text-rose-600 cursor-pointer transition"
                  title="Xoá folder"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
                <span className="text-[11px] text-stone-500 ml-1">{count}</span>
              </div>
            </div>
          )}
          {hasChildren && isExpanded && renderFolderTree(folder.id, depth + 1)}
        </div>
      );
    });
  };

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
              {selectedFolder ? ` / ${selectedFolder}` : ""}
            </h1>
            <p className="hidden sm:block text-xs text-stone-500">
              Tổ chức folder cha/con · Gõ phím &amp; Vẽ iPad
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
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
                <span className="hidden lg:inline">Supabase Cloud</span>
              </>
            ) : (
              <>
                <HardDrive className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">Local</span>
              </>
            )}
          </span>

          <button
            type="button"
            onClick={() => openCreateFolderModal()}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-medium cursor-pointer"
            title="Tạo folder mới (cha hoặc con)"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Tạo folder</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCreateNote("text")}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium cursor-pointer"
            title={
              selectedFolder
                ? `Tạo Note Gõ phím trong "${selectedFolder}"`
                : "Tạo Note Gõ phím"
            }
          >
            <Plus className="w-3.5 h-3.5" />
            <Keyboard className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Gõ phím</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCreateNote("canvas")}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
            title={
              selectedFolder
                ? `Tạo Bảng Vẽ iPad trong "${selectedFolder}"`
                : "Tạo Bảng Vẽ iPad"
            }
          >
            <Plus className="w-3.5 h-3.5" />
            <PenTool className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Vẽ iPad</span>
          </button>
        </div>
      </header>

      {/* Split Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Panel: Folders + Notes List */}
        <div
          className={`${
            mobileShowEditor ? "hidden md:flex" : "flex"
          } w-full md:w-76 lg:w-84 border-r border-stone-200 bg-white flex-col shrink-0`}
        >
          {/* Folders Section */}
          <div className="p-3 border-b border-stone-200 space-y-2 bg-stone-50/50">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                Thư mục ({folders.length})
              </span>
              <button
                type="button"
                onClick={() => openCreateFolderModal()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Tạo folder
              </button>
            </div>

            <div className="space-y-0.5 max-h-52 overflow-y-auto pr-0.5">
              {/* All Notes */}
              <button
                type="button"
                onClick={() => setSelectedFolder(null)}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  selectedFolder === null
                    ? "bg-amber-100/80 text-amber-900"
                    : "text-stone-700 hover:bg-stone-100"
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <FolderOpen className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span className="truncate">Tất cả ghi chú</span>
                </span>
                <span className="text-[11px] text-stone-500">
                  {notes.length}
                </span>
              </button>

              {renderFolderTree(null, 0)}
            </div>
          </div>

          {/* Search & Mode Filter */}
          <div className="p-3 border-b border-stone-200 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm file trong thư mục..."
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

          {/* Notes List */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {loading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-stone-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                Đang tải ghi chú...
              </div>
            ) : filteredNotes.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-stone-500 space-y-2">
                <FileText className="w-8 h-8 text-stone-300 mx-auto" />
                <p>
                  {selectedFolder
                    ? `Chưa có file nào trong folder "${selectedFolder}".`
                    : "Chưa có ghi chú nào."}
                </p>
                <p className="text-[11px] text-stone-400">
                  Bấm <strong>+ Gõ phím</strong> hoặc{" "}
                  <strong>+ Vẽ iPad</strong> ở góc trên để tạo file mới.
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
                        title="Xoá file"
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
                    placeholder="Tiêu đề file ghi chú..."
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border border-stone-200 bg-white text-sm sm:text-base font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <select
                    value={activeNote.folder || "Chung"}
                    onChange={(e) =>
                      handleNoteChange({
                        ...activeNote,
                        folder: e.target.value,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-xl border border-stone-200 bg-white text-xs text-stone-700 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                    title="Chuyển sang folder khác"
                  >
                    {folderOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        📁 {opt}
                      </option>
                    ))}
                  </select>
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
                {selectedFolder
                  ? `Tạo file mới trong folder "${selectedFolder}"`
                  : "Chọn một ghi chú bên trái hoặc tạo file mới"}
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

      {/* Create Folder Modal */}
      {folderModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleCreateFolder();
            }}
            className="w-full max-w-md rounded-2xl bg-white border border-stone-200 shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-stone-900 flex items-center gap-2 text-sm">
                <FolderPlus className="w-4 h-4 text-amber-700" />
                Tạo folder mới
              </h2>
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Tên folder
                </label>
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="Ví dụ: Công việc, Dự án X, Học tập..."
                  autoFocus
                  required
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">
                  Folder cha
                </label>
                <select
                  value={newFolderParentId}
                  onChange={(e) => setNewFolderParentId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                >
                  <option value="">
                    (Không có — Đây là folder cha)
                  </option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      📁 {f.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-stone-600 hover:bg-stone-100 cursor-pointer"
              >
                Huỷ
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
              >
                Tạo folder
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
