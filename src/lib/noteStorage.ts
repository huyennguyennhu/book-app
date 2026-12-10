import {
  DEFAULT_CANVAS_DATA,
  type CanvasData,
  type NoteFolder,
  type NoteImageItem,
  type StudyNote,
  type StudyNoteMode,
} from "@/types/note";
import { getSupabaseClient } from "./supabase";
import { generateId } from "./storage";
import { idbDelete, idbGetAll, idbPut } from "./idb";

interface StudyNoteRow {
  id: string;
  title: string;
  folder: string;
  mode: StudyNoteMode;
  content: string;
  images: NoteImageItem[] | null;
  canvas_data: CanvasData | null;
  created_at: string;
  updated_at: string;
}

function mapRow(r: StudyNoteRow): StudyNote {
  return {
    id: r.id,
    title: r.title,
    folder: r.folder || "Chung",
    mode: r.mode === "canvas" ? "canvas" : "text",
    content: r.content ?? "",
    images: Array.isArray(r.images) ? r.images : [],
    canvasData: r.canvas_data ?? DEFAULT_CANVAS_DATA,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function listStudyNotes(): Promise<StudyNote[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("study_notes")
      .select("*")
      .order("updated_at", { ascending: false });
    if (error) throw error;
    return (data as StudyNoteRow[]).map(mapRow);
  }
  const all = await idbGetAll<StudyNote>("study_notes");
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function upsertStudyNote(note: StudyNote): Promise<StudyNote> {
  const updated: StudyNote = {
    ...note,
    updatedAt: new Date().toISOString(),
  };
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from("study_notes").upsert({
      id: updated.id,
      title: updated.title,
      folder: updated.folder,
      mode: updated.mode,
      content: updated.content,
      images: updated.images,
      canvas_data: updated.canvasData,
      created_at: updated.createdAt,
      updated_at: updated.updatedAt,
    });
    if (error) throw error;
    return updated;
  }
  await idbPut("study_notes", updated);
  return updated;
}

export async function deleteStudyNote(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from("study_notes").delete().eq("id", id);
    if (error) throw error;
    return;
  }
  await idbDelete("study_notes", id);
}

async function blobToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function compressImageIfNeeded(file: File | Blob): Promise<{ blob: Blob; ext: string; contentType: string }> {
  const type = file.type || "image/png";
  // Skip GIF/SVG to preserve animation/vector behavior.
  if (type.includes("gif") || type.includes("svg")) {
    return { blob: file, ext: type.includes("svg") ? "svg" : "gif", contentType: type };
  }

  // Only compress raster images in browser contexts.
  if (typeof window === "undefined" || !type.startsWith("image/")) {
    const ext = type.includes("/") ? type.split("/")[1].replace(/[^a-zA-Z0-9]/g, "") || "png" : "png";
    return { blob: file, ext, contentType: type };
  }

  try {
    const url = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Image load failed"));
      el.src = url;
    });
    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const targetW = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const targetH = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    // If already small and not jpeg-heavy, keep original to avoid quality loss.
    const originalBytes = (file as File).size ?? 0;
    if (scale === 1 && originalBytes > 0 && originalBytes < 900_000) {
      URL.revokeObjectURL(url);
      const ext = type.includes("/") ? type.split("/")[1].replace(/[^a-zA-Z0-9]/g, "") || "png" : "png";
      return { blob: file, ext, contentType: type };
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No canvas context");
    ctx.drawImage(img, 0, 0, targetW, targetH);
    URL.revokeObjectURL(url);

    const preferJpeg = type.includes("jpeg") || type.includes("jpg") || type.includes("webp");
    const outType = preferJpeg ? "image/jpeg" : "image/jpeg"; // normalize for size/perf
    const quality = 0.84;
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), outType, quality);
    });
    // Use compressed only when it helps.
    if (originalBytes > 0 && blob.size > originalBytes * 0.95) {
      const ext = type.includes("/") ? type.split("/")[1].replace(/[^a-zA-Z0-9]/g, "") || "png" : "png";
      return { blob: file, ext, contentType: type };
    }
    return { blob, ext: "jpg", contentType: outType };
  } catch {
    const ext = type.includes("/") ? type.split("/")[1].replace(/[^a-zA-Z0-9]/g, "") || "png" : "png";
    return { blob: file, ext, contentType: type };
  }
}

/**
 * Upload an image file (from file input or clipboard paste) to Supabase Storage (`note-images`)
 * or convert to Data URL in Local IndexedDB mode.
 */
export async function uploadNoteImage(
  file: File | Blob,
  noteId: string
): Promise<string> {
  const prepared = await compressImageIfNeeded(file);
  const sb = getSupabaseClient();
  if (sb) {
    const path = `${noteId}/${generateId()}.${prepared.ext || "png"}`;
    const { error } = await sb.storage
      .from("note-images")
      .upload(path, prepared.blob, {
        contentType: prepared.contentType || "image/png",
        upsert: false,
      });
    if (error) throw error;
    const { data } = sb.storage.from("note-images").getPublicUrl(path);
    return data.publicUrl;
  }

  return blobToDataUrl(prepared.blob);
}

// ---------- Note Folders ----------
interface NoteFolderRow {
  id: string;
  name: string;
  parent_id: string | null;
  created_at: string;
  updated_at: string;
}

function mapFolderRow(r: NoteFolderRow): NoteFolder {
  return {
    id: r.id,
    name: r.name,
    parentId: r.parent_id ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function listNoteFolders(): Promise<NoteFolder[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("note_folders")
      .select("*")
      .order("name", { ascending: true });
    if (error) throw error;
    return (data as NoteFolderRow[]).map(mapFolderRow);
  }
  const all = await idbGetAll<NoteFolder>("note_folders");
  return all.sort((a, b) => a.name.localeCompare(b.name));
}

export async function createNoteFolder(
  name: string,
  parentId: string | null = null
): Promise<NoteFolder> {
  const now = new Date().toISOString();
  const folder: NoteFolder = {
    id: generateId(),
    name: name.trim(),
    parentId,
    createdAt: now,
    updatedAt: now,
  };
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from("note_folders").insert({
      id: folder.id,
      name: folder.name,
      parent_id: folder.parentId,
      created_at: folder.createdAt,
      updated_at: folder.updatedAt,
    });
    if (error) throw error;
    return folder;
  }
  await idbPut("note_folders", folder);
  return folder;
}

export async function renameNoteFolder(
  folder: NoteFolder,
  newName: string
): Promise<NoteFolder> {
  const trimmed = newName.trim();
  const now = new Date().toISOString();
  const updated: NoteFolder = { ...folder, name: trimmed, updatedAt: now };
  const sb = getSupabaseClient();
  if (sb) {
    const { error: fErr } = await sb
      .from("note_folders")
      .update({ name: trimmed, updated_at: now })
      .eq("id", folder.id);
    if (fErr) throw fErr;
    await sb
      .from("study_notes")
      .update({ folder: trimmed, updated_at: now })
      .eq("folder", folder.name);
    return updated;
  }
  await idbPut("note_folders", updated);
  const allNotes = await idbGetAll<StudyNote>("study_notes");
  for (const n of allNotes) {
    if (n.folder === folder.name) {
      await idbPut("study_notes", { ...n, folder: trimmed, updatedAt: now });
    }
  }
  return updated;
}

export async function deleteNoteFolder(folder: NoteFolder): Promise<void> {
  const now = new Date().toISOString();
  const sb = getSupabaseClient();
  if (sb) {
    await sb
      .from("study_notes")
      .update({ folder: "Chung", updated_at: now })
      .eq("folder", folder.name);
    const { error } = await sb
      .from("note_folders")
      .delete()
      .eq("id", folder.id);
    if (error) throw error;
    return;
  }
  const allNotes = await idbGetAll<StudyNote>("study_notes");
  for (const n of allNotes) {
    if (n.folder === folder.name) {
      await idbPut("study_notes", { ...n, folder: "Chung", updatedAt: now });
    }
  }
  await idbDelete("note_folders", folder.id);
}
