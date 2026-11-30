import { getDb } from "./db";
import { logEvent } from "./events";
import { audit } from "./audit";

// Flavour codes: the 2-letter code per bulk item (PLAN.md Appendix A). The only
// master data we store, because the Ratecard does not have it. New flavours: the
// app suggests a free code from the name + line, and an admin confirms it. Codes
// are never reused.

export type FlavourStatus = "confirmed" | "suggested" | "retired";

export interface FlavourCode {
  code: string;
  name: string;
  category: string | null;
  note: string | null;
  status: FlavourStatus;
  source: string | null;
  suggested_by: string | null;
  created_at: string;
}

// Second letter of a code = the product line (PLAN.md Appendix A). Matched by a
// substring of the catalog category. First match wins, so order matters.
const LINE_BY_CATEGORY: [RegExp, string][] = [
  [/ragi/, "R"],
  [/quinoa/, "Q"],
  [/jowar\s*puff/, "J"],
  [/jowar\s*chip/, "W"],
  [/multigrain/, "G"],
  [/millet\s*finger/, "F"],
  [/popped\s*chip/, "H"],
  [/chickpea\s*puff/, "K"],
  [/makhana/, "M"],
  [/chikki/, "C"],
  [/chakli/, "L"],
  [/peanut/, "N"],
  [/almond/, "A"],
  [/cashew|nut\s*jar/, "C"],
  [/dipster/, "D"],
  [/cookie/, "O"],
  [/spread/, "S"],
];

function lineLetter(category: string): string | null {
  const c = category.toLowerCase();
  for (const [re, letter] of LINE_BY_CATEGORY) if (re.test(c)) return letter;
  return null;
}

/** Distinct A-Z letters from a string, in order of first appearance. */
function lettersOf(s: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const ch of s.toUpperCase()) {
    if (ch >= "A" && ch <= "Z" && !seen.has(ch)) {
      seen.add(ch);
      out.push(ch);
    }
  }
  return out;
}

/**
 * Suggest a free 2-letter code: first letter = the flavour (first word), second =
 * the product line. Falls back through other letters of the name, then A–Z pairs,
 * until it finds one not already taken. Pure — pass the set of taken codes.
 */
export function suggestCode(name: string, category: string, taken: Set<string>): string {
  const free = (c: string) => /^[A-Z]{2}$/.test(c) && !taken.has(c);
  const nameLetters = lettersOf(name);
  const first = nameLetters[0] ?? "X";
  const line = lineLetter(category) ?? lettersOf(category)[0] ?? nameLetters[1] ?? "X";

  if (free(first + line)) return first + line;
  for (const L of nameLetters.slice(1)) if (free(first + L)) return first + L;
  for (const F of nameLetters) for (const L of nameLetters) if (free(F + L)) return F + L;
  for (let a = 65; a <= 90; a++)
    for (let b = 65; b <= 90; b++) {
      const c = String.fromCharCode(a) + String.fromCharCode(b);
      if (free(c)) return c;
    }
  throw new Error("No free 2-letter code remains"); // 676 combinations — unreachable
}

export async function listFlavourCodes(status?: FlavourStatus): Promise<FlavourCode[]> {
  const sql = getDb();
  return (await sql`
    select code, name, category, note, status, source, suggested_by, created_at
    from flavour_codes
    where (${status ?? null}::text is null or status = ${status ?? null})
    order by status, code
  `) as FlavourCode[];
}

export async function getFlavourCode(code: string): Promise<FlavourCode | null> {
  const sql = getDb();
  const rows = (await sql`
    select code, name, category, note, status, source, suggested_by, created_at
    from flavour_codes where code = ${code}
  `) as FlavourCode[];
  return rows[0] ?? null;
}

async function takenCodes(): Promise<Set<string>> {
  const sql = getDb();
  const rows = (await sql`select code from flavour_codes`) as { code: string }[];
  return new Set(rows.map((r) => r.code));
}

/**
 * Create a suggested code for a new flavour. The app picks the code; an admin
 * confirms it later. Returns the created row.
 */
export async function createSuggestion(input: {
  name: string;
  category: string;
  suggestedBy?: string | null;
}): Promise<FlavourCode> {
  const name = input.name.trim();
  const category = input.category.trim();
  if (!name) throw new Error("name is required");

  const taken = await takenCodes();
  const code = suggestCode(name, category, taken);

  const sql = getDb();
  const rows = (await sql`
    insert into flavour_codes (code, name, category, status, source, suggested_by)
    values (${code}, ${name}, ${category || null}, 'suggested', 'app-suggested', ${input.suggestedBy ?? null})
    returning code, name, category, note, status, source, suggested_by, created_at
  `) as FlavourCode[];

  await logEvent({
    type: "flavour.suggested",
    module: "m2",
    actor: input.suggestedBy ?? null,
    entityType: "flavour_code",
    entityId: code,
    payload: { name, category },
  });
  return rows[0];
}

/** Admin confirms a suggested code, optionally overriding it with a chosen code. */
export async function confirmSuggestion(input: {
  code: string;
  by?: string | null;
  overrideCode?: string;
}): Promise<FlavourCode> {
  const current = await getFlavourCode(input.code);
  if (!current) throw new Error(`Unknown code ${input.code}`);

  let finalCode = input.code;
  if (input.overrideCode && input.overrideCode !== input.code) {
    const chosen = input.overrideCode.toUpperCase();
    if (!/^[A-Z]{2}$/.test(chosen)) throw new Error("A code must be two letters A–Z");
    const taken = await takenCodes();
    if (taken.has(chosen)) throw new Error(`Code ${chosen} is already taken`);
    finalCode = chosen;
  }

  const sql = getDb();
  const rows = (await sql`
    update flavour_codes
    set status = 'confirmed', code = ${finalCode}
    where code = ${input.code}
    returning code, name, category, note, status, source, suggested_by, created_at
  `) as FlavourCode[];

  await audit({
    actor: input.by ?? null,
    action: "flavour.confirmed",
    entityType: "flavour_code",
    entityId: finalCode,
    before: current,
    after: rows[0],
  });
  await logEvent({
    type: "flavour.confirmed",
    module: "m2",
    actor: input.by ?? null,
    entityType: "flavour_code",
    entityId: finalCode,
    payload: { name: rows[0].name },
  });
  return rows[0];
}

/** Retire a code so it is never reused, keeping old batch codes unambiguous. */
export async function retireCode(code: string, by?: string | null): Promise<void> {
  const current = await getFlavourCode(code);
  if (!current) throw new Error(`Unknown code ${code}`);
  const sql = getDb();
  await sql`update flavour_codes set status = 'retired' where code = ${code}`;
  await audit({
    actor: by ?? null,
    action: "flavour.retired",
    entityType: "flavour_code",
    entityId: code,
    before: current,
    after: { ...current, status: "retired" },
  });
}
