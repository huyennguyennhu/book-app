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

  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const notesRef = useRef<StudyNote[]>([]);
  const dirtyRevRef = useRef<Map<string, number>>(new Map());
  const savedRevRef = useRef<Map<string, number>>(new Map());
  const inFlightRef = useRef<Set<string>>(new Set());
  const pendingSaveRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);

  const [saveError, setSaveError] = useState<string | null>(null);

  const flushSave = useCallback(async (noteId: string) => {
    if (inFlightRef.current.has(noteId)) {
      pendingSaveRef.current.add(noteId);
      return;
    }
    const note = notesRef.current.find((n) => n.id === noteId);
    if (!note) return;
    const rev = dirtyRevRef.current.get(noteId) ?? 0;
    const savedRev = savedRevRef.current.get(noteId) ?? 0;
    if (rev === savedRev) return;

    inFlightRef.current.add(noteId);
    setSaving(true);
    setSaveError(null);
    try {
      await upsertStudyNote(note);
      // Only mark clean if no newer local edits happened while saving.
      if ((dirtyRevRef.current.get(noteId) ?? 0) === rev) {
        savedRevRef.current.set(noteId, rev);
      }
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1200);
    } catch (err) {
      console.error("Save note failed:", err);
      setSaveError("Lưu thất bại, sẽ thử lại...");
      // Keep dirty state and retry shortly (without losing latest in-memory edits).
      setTimeout(() => {
        pendingSaveRef.current.add(noteId);
        void flushSave(noteId);
      }, 1500);
    } finally {
      inFlightRef.current.delete(noteId);
      const latestRev = dirtyRevRef.current.get(noteId) ?? 0;
      const latestSaved = savedRevRef.current.get(noteId) ?? 0;
      const needsAnother = pendingSaveRef.current.has(noteId) || latestRev !== latestSaved;
      pendingSaveRef.current.delete(noteId);
      if (needsAnother) {
        // Save the latest snapshot (user may have typed during the previous save).
        void flushSave(noteId);
      } else {
        // Only clear "saving" when nothing else is dirty/in-flight.
        const anyDirty = Array.from(dirtyRevRef.current.keys()).some((id) => {
          const r = dirtyRevRef.current.get(id) ?? 0;
          const s = savedRevRef.current.get(id) ?? 0;
          return r !== s || inFlightRef.current.has(id);
        });
        if (!anyDirty) setSaving(false);
      }
    }
  }, []);

  const scheduleSave = useCallback((noteId: string, delay = 700) => {
    const existing = saveTimersRef.current.get(noteId);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      saveTimersRef.current.delete(noteId);
      void flushSave(noteId);
    }, delay);
    saveTimersRef.current.set(noteId, timer);
  }, [flushSave]);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setStorageMode(getStorageMode());
      const [notesData, foldersData] = await Promise.all([
        listStudyNotes(),
        listNoteFolders(),
      ]);
      setNotes(notesData);
      notesRef.current = notesData;
      const revMap = new Map<string, number>();
      notesData.forEach((n) => revMap.set(n.id, 0));
      dirtyRevRef.current = revMap;
      savedRevRef.current = new Map(revMap);
      setFolders(foldersData);
      setExpandedFolders(new Set(foldersData.map((f) => f.id)));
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
      for (const t of saveTimersRef.current.values()) clearTimeout(t);
      saveTimersRef.current.clear();
      // Best-effort flush of latest in-memory note snapshots.
      for (const n of notesRef.current) {
        const rev = dirtyRevRef.current.get(n.id) ?? 0;
        const savedRev = savedRevRef.current.get(n.id) ?? 0;
        if (rev !== savedRev) {
          void upsertStudyNote(n);
        }
      }
    };
  }, [loadData]);

  useEffect(() => {
    const flushDirty = () => {
      for (const n of notesRef.current) {
        const rev = dirtyRevRef.current.get(n.id) ?? 0;
        const savedRev = savedRevRef.current.get(n.id) ?? 0;
        if (rev !== savedRev) void upsertStudyNote(n);
      }
    };
    const onVis = () => { if (document.visibilityState === "hidden") flushDirty(); };
    window.addEventListener("beforeunload", flushDirty);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("beforeunload", flushDirty);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const persistNoteNow = useCallback(async (note: StudyNote) => {
    // Flush a specific note immediately (used by "Lưu ngay").
    notesRef.current = notesRef.current.map((n) => (n.id === note.id ? note : n));
    const existing = saveTimersRef.current.get(note.id);
    if (existing) {
      clearTimeout(existing);
      saveTimersRef.current.delete(note.id);
    }
    dirtyRevRef.current.set(note.id, (dirtyRevRef.current.get(note.id) ?? 0) + 1);
    setNotes((prev) => prev.map((n) => (n.id === note.id ? note : n)));
    await flushSave(note.id);
  }, [flushSave]);

  const handleNoteChange = (updated: StudyNote) => {
    // Update local state immediately; save the latest snapshot from ref (not stale closure).
    notesRef.current = notesRef.current.map((n) => (n.id === updated.id ? updated : n));
    dirtyRevRef.current.set(updated.id, (dirtyRevRef.current.get(updated.id) ?? 0) + 1);
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    scheduleSave(updated.id);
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
    notesRef.current = [saved, ...notesRef.current];
    dirtyRevRef.current.set(saved.id, 0);
    savedRevRef.current.set(saved.id, 0);
    setNotes((prev) => [saved, ...prev]);
    setActiveId(saved.id);
    if (folderOverride) {
      setSelectedFolder(folderOverride);
      const folderObj = folders.find((f) => f.name === folderOverride);
      if (folderObj) {
        setExpandedFolders((prev) => new Set([...prev, folderObj.id]));
      }
    }
    setMobileShowEditor(true);
  };

  const handleDeleteNote = async (note: StudyNote) => {
    if (!window.confirm(`Xoá ghi chú "${note.title}"?`)) return;
    const t = saveTimersRef.current.get(note.id);
    if (t) { clearTimeout(t); saveTimersRef.current.delete(note.id); }
    dirtyRevRef.current.delete(note.id);
    savedRevRef.current.delete(note.id);
    pendingSaveRef.current.delete(note.id);
    await deleteStudyNote(note.id);
    notesRef.current = notesRef.current.filter((n) => n.id !== note.id);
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
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      next.add(created.id);
      if (parentId) next.add(parentId);
      return next;
    });
    setSelectedFolder(created.name);
    setFilterMode("all");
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

  const folderOptions = useMemo(() => {
    const set = new Set<string>(["Chung"]);
    folders.forEach((f) => set.add(f.name));
    notes.forEach((n) => {
      if (n.folder) set.add(n.folder);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [folders, notes]);

  const searchLower = search.trim().toLowerCase();

  const matchesSearch = (n: StudyNote) => {
    if (!searchLower) return true;
    return (
      n.title.toLowerCase().includes(searchLower) ||
      (n.folder || "").toLowerCase().includes(searchLower)
    );
  };

  // Flat filtered list for "Gõ phím" / "Vẽ iPad" tabs
  const flatModeNotes = notes.filter((n) => {
    if (filterMode !== "all" && n.mode !== filterMode) return false;
    return matchesSearch(n);
  });

  // Notes whose folder is not in `folders` (e.g. "Chung") shown at root of Explorer tree
  const folderNameSet = useMemo(
    () => new Set(folders.map((f) => f.name)),
    [folders]
  );
  const rootNotes = notes.filter(
    (n) => !folderNameSet.has(n.folder || "Chung") && matchesSearch(n)
  );

  const activeNote = notes.find((n) => n.id === activeId) ?? null;

  const renderNoteTreeItem = (n: StudyNote, depth: number) => {
    const isSelected = n.id === activeId;
    return (
      <div
        key={n.id}
        onClick={() => {
          setActiveId(n.id);
          setMobileShowEditor(true);
        }}
        style={{ paddingLeft: `${depth * 14 + 10}px` }}
        className={`group flex items-center justify-between pr-2 py-1.5 rounded-lg text-xs cursor-pointer transition ${
          isSelected
            ? "bg-amber-100/90 text-amber-950 font-semibold"
            : "text-stone-700 hover:bg-stone-100"
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {n.mode === "canvas" ? (
            <PenTool className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          ) : (
            <Keyboard className="w-3.5 h-3.5 text-stone-500 shrink-0" />
          )}
          <span className="truncate">{n.title || "Không có tiêu đề"}</span>
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void handleDeleteNote(n);
          }}
          className="opacity-0 group-hover:opacity-100 p-0.5 rounded text-stone-400 hover:text-rose-600 cursor-pointer shrink-0 transition"
          title="Xoá file"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    );
  };

  const renderExplorerTree = (
    parentId: string | null,
    depth = 0
  ): React.ReactNode => {
    const childFolders = folders.filter(
      (f) => (f.parentId ?? null) === parentId
    );
    if (childFolders.length === 0) return null;

    return childFolders.map((folder) => {
      const hasSubFolders = folders.some((f) => f.parentId === folder.id);
      const folderNotes = notes.filter(
        (n) => (n.folder || "Chung") === folder.name && matchesSearch(n)
      );
      const hasContent = hasSubFolders || folderNotes.length > 0;
      const isExpanded = searchLower ? true : expandedFolders.has(folder.id);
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
              onClick={() => {
                setSelectedFolder(folder.name);
                setExpandedFolders((prev) => {
                  const next = new Set(prev);
                  if (next.has(folder.id)) next.delete(folder.id);
                  else next.add(folder.id);
                  return next;
                });
              }}
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
              className={`group flex items-center justify-between pr-2 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                isSelected
                  ? "bg-amber-50 text-amber-900 border border-amber-200/70"
                  : "text-stone-800 hover:bg-stone-100 border border-transparent"
              }`}
            >
              <span className="flex items-center gap-1.5 min-w-0">
                {hasContent ? (
                  isExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  )
                ) : (
                  <span className="w-3.5 shrink-0" />
                )}

                {isExpanded ? (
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
              </div>
            </div>
          )}

          {isExpanded && (
            <div>
              {renderExplorerTree(folder.id, depth + 1)}
              {folderNotes.map((n) => renderNoteTreeItem(n, depth + 1))}
            </div>
          )}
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
        {/* Left Panel: Search + 3 Tabs + Explorer Tree / Mode List */}
        <div
          className={`${
            mobileShowEditor ? "hidden md:flex" : "flex"
          } w-full md:w-76 lg:w-84 border-r border-stone-200 bg-white flex-col shrink-0`}
        >
          {/* Search & Mode Filter */}
          <div className="p-3 border-b border-stone-200 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm file, folder..."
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

          {/* Content Area: Tree in "Tất cả", Flat File List in "Gõ phím" / "Vẽ iPad" */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
            {loading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-stone-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                Đang tải...
              </div>
            ) : filterMode === "all" ? (
              folders.length === 0 && notes.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-stone-500 space-y-2">
                  <FileText className="w-8 h-8 text-stone-300 mx-auto" />
                  <p>Chưa có folder hay ghi chú nào.</p>
                  <p className="text-[11px] text-stone-400">
                    Bấm <strong>Tạo folder</strong>, <strong>+ Gõ phím</strong>{" "}
                    hoặc <strong>+ Vẽ iPad</strong> ở góc trên để bắt đầu.
                  </p>
                </div>
              ) : (
                <div className="space-y-0.5">
                  {selectedFolder && (
                    <button
                      type="button"
                      onClick={() => setSelectedFolder(null)}
                      className="w-full text-left px-2.5 py-1 mb-1 rounded-md text-[11px] text-amber-800 bg-amber-50/70 hover:bg-amber-100/70 cursor-pointer"
                    >
                      Đang chọn folder: <strong>{selectedFolder}</strong> (bấm
                      để bỏ chọn)
                    </button>
                  )}
                  {renderExplorerTree(null, 0)}
                  {rootNotes.map((n) => renderNoteTreeItem(n, 0))}
                </div>
              )
            ) : flatModeNotes.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-stone-500 space-y-2">
                <FileText className="w-8 h-8 text-stone-300 mx-auto" />
                <p>
                  Chưa có file{" "}
                  {filterMode === "canvas" ? "Vẽ iPad" : "Gõ phím"} nào.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {flatModeNotes.map((n) => {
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
                          📁 {n.folder || "Chung"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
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
                  ) : saveError ? (
                    <button
                      type="button"
                      onClick={() => void persistNoteNow(activeNote)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 cursor-pointer"
                      title={saveError}
                    >
                      Lưu lỗi - thử lại
                    </button>
                  ) : savedNotice ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <Check className="w-3.5 h-3.5" />
                      Đã lưu
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void persistNoteNow(activeNote)}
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
