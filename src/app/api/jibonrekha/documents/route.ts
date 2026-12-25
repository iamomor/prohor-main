import { z } from "zod";
import { jsonNoStore } from "@/lib/api-response";
import { readIdentity } from "@/lib/auth/access";
import { boundedJson, sameOriginPost, siteOrigin } from "@/lib/auth/validation";
import { createServerSupabase } from "@/lib/supabase/server";
import {
  DOCUMENT_BUCKET, checkDocument, documentDisplayName, documentPath, documentStorageMissing,
} from "@/features/jibonrekha/entry-extras";

// Mother's own report/document files in the private jr-documents bucket
// (migration 20261225090000). Objects live under her user-id folder and the
// storage RLS policies key on that folder, so this route can only ever touch
// her own files. Until the migration is applied every call answers
// code:"not-enabled" and nothing is stored anywhere else.
async function motherDb() {
  const db = await createServerSupabase();
  const identity = await readIdentity(db);
  if (identity.status !== 200) return { status: identity.status, db: null, userId: null };
  if (identity.profile.role !== "mother" || !db) return { status: 403, db: null, userId: null };
  return { status: 200, db, userId: identity.profile.user_id };
}

const notEnabled = () => jsonNoStore(
  { code: "not-enabled", message: "Document storage is not switched on yet. Nothing was saved." }, 503);

export async function GET() {
  const { db, status, userId } = await motherDb();
  if (!db || !userId) return jsonNoStore({ message: "Sign in as a mother to view your documents." }, status);
  const { data, error } = await db.storage.from(DOCUMENT_BUCKET)
    .list(userId, { limit: 100, sortBy: { column: "created_at", order: "desc" } });
  if (error) return documentStorageMissing(error.message) ? notEnabled()
    : jsonNoStore({ message: "Your documents are unavailable. Try again." }, 503);
  return jsonNoStore({
    documents: (data ?? []).filter(item => item.name && item.id).map(item => ({
      path: `${userId}/${item.name}`,
      name: documentDisplayName(item.name),
      createdAt: item.created_at ?? null,
      size: typeof item.metadata?.size === "number" ? item.metadata.size : null,
    })),
  }, 200);
}

export async function POST(request: Request) {
  if (!sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL)))
    return jsonNoStore({ message: "Request rejected." }, 403);
  const { db, status, userId } = await motherDb();
  if (!db || !userId) return jsonNoStore({ message: "Sign in as a mother to save a document." }, status);
  let form: FormData;
  try { form = await request.formData(); } catch { return jsonNoStore({ message: "Check the file and try again." }, 400); }
  const file = form.get("file");
  if (!(file instanceof File)) return jsonNoStore({ message: "Choose a file first." }, 400);
  const check = checkDocument(file);
  if (!check.ok) return jsonNoStore({
    message: check.reason === "too-large"
      ? "That file is larger than 10 MB. Nothing was saved."
      : "Choose a PDF or a photo (JPG, PNG, WebP or HEIC). Nothing was saved.",
  }, 400);
  const path = documentPath(userId, crypto.randomUUID(), file.name, check.extension);
  const { error } = await db.storage.from(DOCUMENT_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) return documentStorageMissing(error.message) ? notEnabled()
    : jsonNoStore({ message: "Nothing was saved. Check the file and try again." }, 503);
  return jsonNoStore({ saved: true, path, name: documentDisplayName(path) }, 201);
}

const deleteSchema = z.strictObject({ path: z.string().min(1).max(300) });

/** Delete one own document. The path must sit inside her own folder; the
 * storage RLS delete policy enforces the same rule in the database. */
export async function DELETE(request: Request) {
  if (!sameOriginPost(request, siteOrigin(process.env.NEXT_PUBLIC_SITE_URL)))
    return jsonNoStore({ message: "Request rejected." }, 403);
  const { db, status, userId } = await motherDb();
  if (!db || !userId) return jsonNoStore({ message: "Sign in as a mother to delete a document." }, status);
  let raw: unknown;
  try { raw = await boundedJson(request, 4096); } catch { return jsonNoStore({ message: "Invalid request." }, 400); }
  const parsed = deleteSchema.safeParse(raw);
  if (!parsed.success || !parsed.data.path.startsWith(`${userId}/`) || parsed.data.path.includes(".."))
    return jsonNoStore({ message: "That document is not available in your account." }, 404);
  const { data, error } = await db.storage.from(DOCUMENT_BUCKET).remove([parsed.data.path]);
  if (error) return documentStorageMissing(error.message) ? notEnabled()
    : jsonNoStore({ message: "The document could not be deleted. Try again." }, 503);
  if (!data?.length) return jsonNoStore({ message: "That document is not available in your account." }, 404);
  return jsonNoStore({ deleted: true }, 200);
}
