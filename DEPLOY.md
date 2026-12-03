# Deploying to Vercel

Ops Inventory is a standard Next.js 16 app — Vercel auto-detects the build. The
only real work is **setting environment variables** (the public repo contains no
secrets; they live only in Vercel's project settings).

## 1. Create the project

1. In Vercel, **Add New → Project** and import `Snackible/Ops_inventory`.
2. Framework preset: **Next.js** (auto-detected). Build command, output and install
   command are all default — leave them.
3. Don't deploy yet — add the env vars first (below), or the first build will come
   up with no database and no sign-in.

## 2. Environment variables

**A ready-to-import `.env.vercel` is already generated** in the project root with
every value filled in (gitignored, never committed). In Vercel, go to **Project →
Settings → Environment Variables → Import .env**, pick that file, set scope to
Production (and Preview if wanted), then deploy. The tables below document what's
in it.

### Required — core
| Var | Value |
|---|---|
| `DATABASE_URL` | The Neon **`ops_inventory`** database pooled connection string. (Not the CRM's `neondb`.) |
| `SESSION_SECRET` | A fresh random string. Generate one: `openssl rand -hex 32` (or `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`). App-specific — do **not** reuse another app's. |

### Required — sign-in (shared logins sheet)
| Var | Value |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | The service-account email. |
| `GOOGLE_PRIVATE_KEY` | The service-account private key, **as one line with literal `\n`** for newlines (same format the PO tool / dashboards use; the app un-escapes it). Paste it wrapped in double quotes. |
| `LOGINS_SHEET_ID` | The shared accounts spreadsheet id. |
| `PIN_PEPPER` | **Must match the other dashboards** exactly, or peppered passwords won't verify. |

> Sign-in also needs the **`Ops Inventory Roles`** tab to exist in that spreadsheet
> (`username` \| `ops_inventory_role` = operator/qc/admin). Without it, everyone is
> blocked. It's already created. Leaving `LOGINS_SHEET_ID` unset falls back to a
> dev sign-in — never do that in production.

### Optional — live reads (features degrade gracefully if unset)
| Var | Enables |
|---|---|
| `VENDOR_SHEET_ID` | Live vendor dropdown (the "Snackible Master Vendor 2025" sheet). |
| `RATECARD_BASE_URL` | Catalog + hamper box presets, read from the deployed B2B Ratecard app (e.g. `https://ratecard.example.com`). |
| `POCARD_BASE_URL` | Inward's PO matching/autofill and vendor/flavour cross-restriction, read from the deployed PO Card Generator app (e.g. `https://pocard.example.com`). Without it, the PO field is a free-text input, same as before. |
| `PHOTO_DRIVE_FOLDER_ID` | Photo upload — must be a folder in a **Shared Drive** with the service account added as a member (service accounts have no My Drive). |
| `LOGINS_USERS_TAB`, `VENDOR_SHEET_TAB`, `OPS_ROLES_TAB` | Override the default tab names only if yours differ. |

## 3. Database is already migrated

The `ops_inventory` database already has all tables + the 81 flavour codes (we ran
`npm run db:migrate` against it). **Nothing to run on Vercel.** For a *fresh*
database, run locally once, pointed at it:

```bash
DATABASE_URL="<prod-url>" npm run db:migrate
# optional demo data (skip on a real production DB):
DATABASE_URL="<prod-url>" npm run db:seed
```

## 4. Deploy

Click **Deploy**. Every push to `main` then redeploys automatically; pull requests
get preview deployments.

## Notes & gotchas

- **Runtime:** sign-in and photo upload use Node's `crypto`, so those routes run on
  the **Node.js runtime** (the app never sets `runtime = "edge"`). Don't switch them
  to Edge.
- **Neon:** the `@neondatabase/serverless` driver talks to Neon over HTTPS and is
  built for serverless — no connection-pool exhaustion on Vercel.
- **Build needs no env:** `next build` runs without a database (pages are dynamic and
  degrade), so a missing var fails a request at runtime, not the build.
- **Vercel Hobby is non-commercial** per its terms (noted in `PLAN.md`). For
  business use, Vercel Pro, or Cloudflare/Netlify as alternatives.
- **Secrets stay out of git.** `.gitignore` excludes `.env*`; the generated
  `.env.vercel` is imported into Vercel's dashboard, never committed.
