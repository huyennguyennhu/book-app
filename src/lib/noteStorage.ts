import {
  DEFAULT_CANVAS_DATA,
  type CanvasData,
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

/**
 * Upload an image file (from file input or clipboard paste) to Supabase Storage (`note-images`)
 * or convert to Data URL in Local IndexedDB mode.
 */
export async function uploadNoteImage(
  file: File | Blob,
  noteId: string
): Promise<string> {
  const sb = getSupabaseClient();
  if (sb) {
    const ext =
      file.type && file.type.includes("/")
        ? file.type.split("/")[1].replace(/[^a-zA-Z0-9]/g, "")
        : "png";
    const path = `${noteId}/${generateId()}.${ext || "png"}`;
    const { error } = await sb.storage
      .from("note-images")
      .upload(path, file, {
        contentType: file.type || "image/png",
        upsert: false,
      });
    if (error) throw error;
    const { data } = sb.storage.from("note-images").getPublicUrl(path);
    return data.publicUrl;
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
