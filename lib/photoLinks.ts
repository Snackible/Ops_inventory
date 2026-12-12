import { getDb } from "./db";

// One flat list of every uploaded photo / PDF link in the app, so an admin can
// reach the Drive files from one place instead of opening each record.
// Sources: inward batches (vendor label photo, vendor invoice, decision photo)
// and hamper QC reviews.

export type PhotoKind = "label" | "invoice" | "decision" | "hamper_qc";

export const PHOTO_KIND_LABEL: Record<PhotoKind, string> = {
  label: "Vendor label",
  invoice: "Vendor invoice",
  decision: "Batch decision",
  hamper_qc: "Hamper QC",
};

export interface PhotoLink {
  kind: PhotoKind;
  ref: string; // batch code or hamper code
  refHref: string; // where that record lives in the app
  detail: string | null; // product / decision, for context
  url: string;
  at: string; // ISO timestamp
  by: string | null;
}

export async function listPhotoLinks(limit = 500): Promise<PhotoLink[]> {
  const sql = getDb();
  const lim = Math.min(Math.max(limit, 1), 2000);
  const rows = (await sql`
    select * from (
      select 'label' as kind, batch_code as ref, product_name as detail,
        label_photo_url as url, created_at as at, registered_by as by
      from batches where label_photo_url is not null and label_photo_url <> ''
      union all
      select 'invoice', batch_code, product_name, invoice_url, created_at, registered_by
      from batches where invoice_url is not null and invoice_url <> ''
      union all
      select 'decision', batch_code, product_name || ' · ' || status,
        decision_photo_url, coalesce(decided_at, created_at), decided_by
      from batches where decision_photo_url is not null and decision_photo_url <> ''
      union all
      select 'hamper_qc', hamper_code, decision, photo_url, created_at, reviewed_by
      from qc_reviews where photo_url is not null and photo_url <> ''
    ) p
    order by at desc
    limit ${lim}
  `) as {
    kind: PhotoKind;
    ref: string;
    detail: string | null;
    url: string;
    at: string | Date;
    by: string | null;
  }[];

  return rows.map((r) => ({
    kind: r.kind,
    ref: r.ref,
    refHref: r.kind === "hamper_qc" ? "/qc" : "/inward/pending",
    detail: r.detail,
    url: r.url,
    at: new Date(r.at).toISOString(),
    by: r.by,
  }));
}

/** Link to the Drive folder every upload lands in (null when not configured). */
export function photoFolderUrl(): string | null {
  const id = process.env.PHOTO_DRIVE_FOLDER_ID;
  return id ? `https://drive.google.com/drive/folders/${id}` : null;
}
