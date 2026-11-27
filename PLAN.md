# Ops Inventory — Planning Discussion

**Status:** Updated 28 Nov: shared login sheet + module breakdown (section 9A); a few new questions open  **Repo:** Snackible/Ops_inventory  **Started:** 27 Nov 2026

### Decisions (27 Nov)
| Topic | Decision | Still open |
|---|---|---|
| Batch code | **`PR07-00042`**: flavour letters (PR = Peri Peri Ragi Chips) + vendor number (from SUP-07), then a 5-digit running number | Letters = flavour; number runs across all batches and never resets. Final flavour codes (81): Appendix A. Open, not urgent: format for vendor SUP-100+ (2a) |
| Setup | **Neon** DB, **Vercel** hosting, **shared Snackible logins sheet** (ops/admin can sign in; app roles from a new tab), **Next.js**, **2 developers** (tracks in 9A), photos in a **Google Shared Drive**, **public** repo, phone-first app, in-app + push notifications; **build everything, then launch** | — |
| Inward | Catalog + box presets **read from Ratecard**; optional **PO link**; capture vendor best-before, label photo; **admin accepts/holds/rejects** each lot before it can be packed | — |
| Dispatch | **Admin logs** dispatches of QC-approved hampers and loose cartons: customer/order ref, courier + tracking, invoice no. | — |
| FIFO | **Soft, by arrival date:** oldest-arrived batch pre-selected; picking another needs a reason that admin sees | — |
| Packing | **Leftover always weighed, alert above 1% loss; run code `PR07-00042-03` on the carton (dip batch for two-part products); packed-bag stock tracked per SKU; hampers use oldest cartons first (soft)** | — |
| Hamper jobs | **Start from a box preset; worker can edit** contents/add-ons. **One entry = batch of identical hampers; QC picks sample size, checks contents match; photo optional; reject → back to packer (whole batch or chosen hampers) + admin alerted; over box limit allowed with reason.** Loose cartons skip QC | — |

This was worked through as a conversation: each section shows what I understood, what already exists in our other tools (**PO Card Generator** and **B2B Ratecard**), the options, and the decision (✅). The table above is the summary; the sections below keep the reasoning.

---

## 0. What I heard — is this right?

> Bulk stock arrives (e.g. 20 kg ragi chips) and gets a code: **2 letters + 5 digits**. Manufacture date and arrival date are entered.
> A worker takes a batch, fills X bags, and returns the rest (e.g. 19 kg). We record **how many bags, how much is left, and which batch**. **FIFO** is followed so old stock doesn't sit on the shelf.
> **User** profile does all the entries. **Admin** sees stats and history, so complaint records are on file.
> **QC** profile checks packed hampers and approves them, so there is proof of approval. Users have a separate hamper log, so notifications go out when hampers are done and people stay accountable.
> Vendor details come from a Google Sheet. Free hosting, Neon or Mongo.

➜ Your input: Anything missing or wrong? Any other step on the floor (e.g. sealing, labelling, dispatch) we should track?

✅ **Added: Dispatch.** We also track when hampers and cartons leave the building. See section 4A.

---

## 1. What already exists that we can reuse

| Source | What's there | How Ops Inventory could use it |
|---|---|---|
| **PO Card Generator** → vendor Google Sheet ("Snackible Master Vendor 2025" tab) | One row per vendor × product: Sr No, Category, **Vendor CODE (SUP-xx)**, Vendor Name, Address, POC, Contact, Email, GST no., Product name, Rate, GST. The PO tool reads it live with a service account (5-min cache, never copied to DB) and can write new vendors back | Vendor dropdown on inward entry. **SUP code already gives us a stable vendor ID**, so the "Vendor ID column" worry I had is solved |
| **PO Card Generator** → saved POs | PO numbers like `PO/07/Nov/26-27`, with vendor + product lines + quantities (KGS) | Inward entry could say *"this delivery is against PO/07/Nov/26-27"*. Then admin can compare ordered vs received |
| **B2B Ratecard** → catalog (107 items) | Segment (Standard Grammage / One Serving Pack), category (Ragi Chips, Quinoa Puffs, Makhanas…), name, **grammage (e.g. 57 g, 165 g larger pack)**, **shelf life days (70–270)** | Product + bag-size list for packing runs. Grammage tells us kg used per bag; shelf life can work out best-before |
| **B2B Ratecard** → hamper config | **7 box presets**: Zepto Box (max 6 items), Best seller box of 10, Best seller box of 17, Red Magnetic (10), Purple Diwali Box (17), Blue Kappa (17), Pizza Box (8). **3 add-ons**: Diya (pack of two), Personalised Card, Personalised Logo | Hamper presets in the packing log. Max-items gives QC an automatic "is the box over-filled" check |
| **B2B Ratecard** → saved hamper rate cards | Each saved hamper has box instances: which box, how many copies, item list per box, add-ons, client name | A saved/confirmed hamper rate card could become the **packing spec** the worker follows and QC checks against |
| Both apps | Next.js 16 + MongoDB Atlas (free) + Vercel, same Google service-account pattern | Same stack = shared know-how and possibly a shared database cluster |

➜ Your input:
- Should the Ops app **read** the Ratecard catalog and hamper presets (one source of truth), or keep its own copy that admin edits?
- Should inward entries link to a **PO number** from the PO tool?
- Should a hamper job start from a **saved hamper rate card**, or are hampers set up separately on the floor?

✅ **Decided:**
- **Catalog and hamper presets are read from the Ratecard app**, so it's the one source of truth. A flavour or box added there shows up in Ops. The Ratecard already has read endpoints for items and hamper config. The Ops app keeps only what Ratecard doesn't have: the **flavour code** for each item (Appendix A).
- **Inward can optionally link to a PO** from the PO Card Generator (e.g. `PO/07/Nov/26-27`). When it does, admin can compare ordered vs received.
- Hamper jobs start from a **box preset**, not a saved rate card (see 4a).

---

## 2. Inward — registering a bulk lot

**What I understood:** Operator enters product, quantity, manufacture date, arrival date. The system gives a code.

**Open points**

**2a. The 2-letter + 5-digit code.** Some ways it could work:
- Product prefix: `RC00042` = Ragi Chips, lot 42
- Category prefix from the catalog (RC, QP, JP, MK…)
- Vendor-based prefix
- A fixed prefix (e.g. `SN00042`) with the number running for everything

Also: does the number run per prefix or for everything? Does it ever reset (e.g. each financial year, like PO numbers)?

✅ **Decided:** product + number + vendor. **Still to settle: the exact shape.** Some options, using Ragi Chips from vendor SUP-07:
- `RC00042-07`: product letters + 5-digit number + vendor number from the SUP code
- `RC00042-SUP07`: same, with the full SUP code
- `RC07-00042`: product + vendor first, then the number ← chosen (now `PR07-00042` with flavour letters)

*Checked 27 Nov:* the "Snackible Master Vendor 2025" tab has **42 vendors, SUP-01 to SUP-42**. Each code belongs to exactly one vendor, with no gaps and no duplicates. Two-digit numbers cover up to 99 vendors; vendor 100 would need a third digit. A few rows have no code, but the vendor name links them to an existing code. The sheet's categories (Snackible RM, Dipsters RM, Prepackaging, Snackible PM, Dipsters PM) could limit the inward vendor list to food suppliers only.

✅ **Format decided: `PR07-00042`.** PR = flavour (Peri Peri Ragi Chips, see Appendix A), 07 = vendor SUP-07, 00042 = running number.

Follow-ups:
- ✅ **Decided: the number runs across all batches.** Every new batch gets the next number whatever the product or vendor (e.g. `PR07-00041`, then `CM12-00042`). The number alone identifies a batch; the letters and vendor digits make it readable at a glance.
- ✅ **Decided: never resets.** Five digits allow 99,999 batches, so every code stays unique for good.
- ⏳ **Still open (not urgent, 42 of 99 used):** if a vendor reaches SUP-100, should the code become `PR100-00042`?
- ✅ **Decided: the 2 letters stand for the individual flavour**, not the category (e.g. `PR` = Peri Peri Ragi Chips, `CR` = Chatpata Crunch Ragi Chips). The catalog has 79 standard items and 28 single-serve items. Most single-serve items are the same flavour in a smaller pack (e.g. Peri Peri Ragi Chips comes in both), so they would share one code, leaving roughly 80 flavour codes. A few names are spelled differently across packs (e.g. "Protien" vs "Protein" Chakli; "Cheese Millet Finger" vs "Cheddar Cheese Millet Fingers"), and someone needs to confirm whether these are the same flavour.
- ✅ **Decided:** codes are kept in the Ops app (Appendix A is the starting list). For a new flavour, the app suggests a free code and admin confirms it. Codes are never reused.
- Do all ~80 flavours arrive in bulk, or only some (e.g. nut jars, spreads and chocolates may arrive already packed)?

➜ Your input:

**2b. What is "the product" on inward?** The vendor sheet lists what we *buy* (e.g. chocolates, cookies). The Ratecard lists what we *sell* (e.g. "Peri Peri Ragi Chips 57 g"). Is a 20 kg bulk lot always **one sellable flavour**, or can one bulk lot become several catalog items?

➜ Your input:

**2c. Anything else to capture on arrival?** Ideas: vendor invoice/challan no., best-before printed by the vendor, photo of the vendor label, received-by, quality check on arrival (accept / hold / reject).

✅ **Decided: also capture**
- the **vendor's best-before** as printed on the label (used for expiry alerts; FIFO still goes by arrival date)
- a **photo of the vendor label / sack**
- a **quality check on arrival: accept / hold / reject**, with a note. Held or rejected lots can't be picked for packing.

✅ **Admin does the arrival check.** A new lot shows as **"Pending check"** until admin accepts, holds or rejects it, and it can't be packed until accepted. Admin is notified when a lot is registered. A held lot stays blocked until admin releases or rejects it.

➜ Your input:

---

## 3. Packing runs — batch → bags

**What I understood:** Worker takes a batch, fills X bags, returns the leftover. We record bags, leftover, batch.

**Something the app could do automatically:** Bags × grammage (from the catalog) = kg used. Then *opening stock − kg used − leftover* = **loss/spillage**. That shows whether the numbers add up.

**Open points**

**3a. FIFO by what date?** Arrival date, manufacture date, or nearest best-before (FEFO)? They differ when a vendor sends older stock later.

✅ **Decided: arrival date.** The batch that came in first is packed first.

➜ Your input:

**3b. Strict or flexible FIFO?** Options:

✅ **Decided: soft.** The oldest batch is pre-selected; picking another needs a reason that admin sees.
- **Hard block:** worker can only pick the oldest batch
- **Soft:** oldest batch is pre-selected; picking another needs a reason, and admin sees it
- **Advisory:** just a warning

➜ Your input:

**3c. Leftover:** always weighed on a scale, or sometimes estimated? How much loss is normal before admin should be alerted (1%? 2%? a fixed number of grams)?

✅ **Decided: always weighed.** The app works out loss for every run and **alerts admin when loss is over 1%** (e.g. more than 200 g lost from a 20 kg lot).

➜ Your input:

**3d. Bag-level trace:** For complaints, should each packing run get its own code (e.g. `PR07-00042-03`) that's written or stamped on the bag/carton? Without it, a complaint can only be traced to "batches packed that day".

✅ **Decided: the packing-run code goes on the carton**, not on each bag. Complaint tracing reaches the exact run as long as the carton label is kept.
✅ **Run code format: batch code + run number**, e.g. `PR07-00042-03` = 3rd packing run from batch PR07-00042. For two-batch runs (Large Dipster, Sweet Dipster, Pizza Sticks), the code uses the **dip batch** (e.g. `JD03-00051-02`), and the app records the chips/sticks batch with the run.

➜ Your input:

**3e. Packed-bag stock:** Do we also need to track how many *packed bags* are on the shelf (finished goods), and take them off when used in hampers? Or does stock tracking stop at bulk kg?

✅ **Decided: track packed bags too.** The app keeps finished stock per SKU (e.g. 120 × Peri Peri 57 g); packing adds to it, and hampers take from it. ✅ **Hampers follow FIFO on packed cartons too (soft):** the oldest packed run of each SKU is pre-selected, picking another needs a reason, and each hamper records which runs it used. That completes the trace: hamper → carton run → batch → vendor.

➜ Your input:

---

## 4. Hampers — logging and QC

**What I understood:** Users log hampers in a separate log. When a hamper is done, a notification goes out. QC checks it and approves, and the approval is kept as proof.

**Open points**

**4a. Where does a hamper job come from?**

✅ **Decided:** the worker picks a **box preset** (Zepto, Purple Diwali, etc.) and can **edit** the contents and add-ons. ✅ Going over the box's item limit shows a **warning and is allowed with a reason**, which QC sees. Presets are maintained in the **Ratecard** (decided in section 1). Suggestion, not yet confirmed: highlight changes from the preset for QC.

➜ Your input:

**4b. One entry = one hamper, or one entry = "50 × Purple Diwali Box for Client X"?** If it's a batch, does QC check every box or a sample?

✅ **Decided: one entry = a batch of identical hampers** (e.g. 50 × Purple Diwali Box for Client X). **QC checks a sample**: QC decides how many and enters the number checked. On a fail, **QC chooses** whether the whole batch or only specific hampers go back to the packer.

➜ Your input:

**4c. What does QC check?** A starting list to edit: contents match spec, item count within box max, add-ons included (diya, card, logo), seals intact, best-before OK, presentation. Is a **photo** required for every approval?

✅ **Photo is not required** for approval. QC can add one if useful. Proof of approval = QC's name + time + number sampled + the checklist. **Checklist: contents match**, meaning items and counts match the hamper entry and add-ons (diya, card, logo) are included. Admin can add more checks later.

➜ Your input:

**4d. When QC rejects:** does the same worker fix it and resubmit? Should admin be told about rejections?

✅ **Decided: back to the same packer to fix and resubmit, and admin is alerted on every reject.** Old QC reviews stay in history.

➜ Your input:

---

## 4A. Dispatch (added 27 Nov)

**What I understood:** you want a record of when packed hampers/cartons leave, so the trail goes all the way to the customer.

**Open points**
✅ **Decided:**
- **Admin logs dispatches.**
- Each dispatch records the **customer / order ref, courier + tracking no., and invoice no.**, plus the date and what went out.
- What can go out: **QC-approved hampers, and loose cartons** for bulk/B2B orders. Cartons are taken off packed-bag stock and keep their run code, so a complaint on a B2B order still traces back to the batch.

✅ **Loose cartons don't need QC**; only hampers go through the QC queue.

➜ Your input:

---

## 5. Notifications

**Who should hear about what?** A first guess to correct:

| Event | Notify |
|---|---|
| Hamper submitted for QC | QC |
| QC approved / rejected | Packer (and admin on reject?) |
| High loss on a packing run | Admin |
| FIFO skipped | Admin |
| Batch nearing best-before / sitting too long | Admin |

**Channel?** Free options: in-app bell, phone/browser push (if the app is installed on the home screen), email, Google Chat or Slack channel message. WhatsApp needs a paid API.

➜ Your input:

✅ **Decided: in-app bell + phone push** (free; works once the app is added to the phone's home screen. On iPhones this needs iOS 16.4 or later). No email or chat for now.
Notifications so far: QC when a hamper batch is submitted; packer on approve/reject; admin on every QC reject, loss over 1%, FIFO skip, and each new lot waiting for the arrival check.

---

## 6. Admin — stats, history, complaints

Possible views (please mark what matters, cross out what doesn't):
- Stock on hand per product / batch, and how old it is
- FIFO skips by worker
- Bags packed per day / worker / product; loss %
- Hampers per day; QC pass rate; time from packed → approved
- Kg received per vendor; received vs PO
- **Trace search:** complaint → hamper → bags → batch → vendor → MFG date → who packed → who QC'd
- **Complaint log** stored in the app (date, customer, product, issue, linked batch, action taken)
- CSV export

➜ Your input: Which 3–4 of these do you need on day one?

✅ **Decided: all four on day one:**
1. **Stock & batch age:** kg per flavour/batch, packed-bag stock per SKU, batch age, near best-before
2. **Trace search:** complaint → hamper/carton → packing run → batch → vendor, plus who packed and who QC'd
3. **Alerts & flags:** loss over 1%, FIFO skips, QC rejects, lots pending the arrival check
4. **Daily output:** bags packed and hampers done per day and per worker; QC pass rate

Not yet decided: complaint log, CSV export, vendor stats (received vs PO).

---

## 7. People, devices, logins

**Roles so far, from decisions above:**
| Role | Does |
|---|---|
| Operator | Registers inward lots, packing runs, hamper packing |
| QC | Checks and approves/rejects hampers (with proof) |
| Admin | **Accepts/holds/rejects arriving lots**, **logs dispatches**, sees stats, history, trace, complaints; confirms new flavour codes |

- Roughly how many workers, QC people, admins?
- Shared tablet on the floor, or each person's own phone?
- Login idea: admin/QC sign in with their Snackible Google account; floor workers use name + short PIN on a shared tablet. Does that fit, or does everyone have an email?
- Can one person be both admin and QC?

➜ Your input:

✅ **Decided: everyone uses their own phone; 5–15 people.** So the app is built phone-first.
~~Login: username + 4-digit PIN, users created in this app~~ → **replaced 28 Nov:**

✅ **Login uses the shared Snackible logins sheet** (the same `Users` tab that the Ops x B2B Dashboard, B2B Delivery Tracker and CRM sign in against). One account works across all these dashboards.

How that sheet works today (from the Ops x B2B Dashboard code and the shared accounts setup notes):
- **Columns**, found by header name in any order: `username`, `password`, `role` (`ops`, `b2b`, `admin`, `master-admin`), `account_id`, `display_name`, `Email`, `Contact`, `Reset`.
- **Passwords are stored hashed** using the shared `pinVault.js` file. We copy it in unchanged and use the same `PIN_PEPPER` secret as the other dashboards.
- **New passwords must be 6–100 characters** (shared rule). Old 4-digit codes still sign in until they're changed.
- **Register a user:** gated by the master password. **Reset a password:** gated by an admin who has a `*` in their own `Reset` cell. Both screens already exist in the other dashboards, so we copy their pattern.
- The sheet lives on its own spreadsheet, shared with the service account. Its ID goes in env vars only, never in this public repo.

⚠️ **Conflicts with earlier decisions, need your call:**
1. **4-digit PIN → 6+ characters.** The shared sheet requires 6–100 characters for new passwords, so our 4-digit PIN decision can't stand as-is.
2. **Roles.** The sheet's `role` column only knows `ops / b2b / admin / master-admin`, and the Ops x B2B Dashboard treats **any other role as `b2b`**. Writing `qc` or `operator` there would change how those people appear in that dashboard. We need another way to mark who is Operator / QC / Admin *in this app* (see questions).
3. **Who can sign in to Ops Inventory:** everyone in the sheet, or only people given an Ops Inventory role?

✅ **Answered 28 Nov:**
- **Passwords follow the shared rule** (6–100 characters for new ones). The 4-digit PIN decision is dropped.
- **Ops Inventory roles come from a new tab** in the logins spreadsheet, which you'll create later. The shared `role` column is left alone, so other dashboards are unaffected. Suggested layout (your call when you make it): `username` | `ops_inventory_role` (`operator` / `qc` / `admin`), matched to the Users tab by username, columns found by header name like the Users tab.
- **Who can sign in: everyone whose shared role is `ops` or `admin`** (including `master-admin`). `b2b` accounts are turned away.
- ✅ **Someone with `ops`/`admin` but no row in the new tab is blocked** until they're added, with a message like "You don't have access to Ops Inventory yet, ask an admin to add you." So to sign in you need **both** an `ops`/`admin` account in the Users tab **and** a row in the new tab.

---

## 8. Tech choices (your call — trade-offs below)

### 8a. Database

| | Reuse **MongoDB Atlas** (what PO tool + Ratecard use) | **Neon** (Postgres) |
|---|---|---|
| Cost | Free M0 cluster. One free cluster per project, shared 512 MB across databases | Free tier ~0.5 GB |
| Fit with existing tools | Same driver, same patterns, could even sit on the same cluster as a new database | New tool in the stack |
| Fit for this app | Fine; stock math and traceability need more care in code (aggregations, transactions) | Built for this kind of data: transactions, "stock can't go below zero" rules, joins for trace/stats |
| Watch-outs | If it shares a cluster with the other two apps, all three share the 512 MB and the connection limits | Database sleeps when idle → first load after a quiet spell ~1 s slower |

Both are fine at our volume (text records are tiny; photos stored elsewhere).

➜ Your input: Atlas (consistency with existing tools) or Neon (better fit for stock ledger)? If Atlas, same cluster or a new free one?

### 8b. Hosting
Both existing tools are on Vercel. One thing to know: Vercel's free Hobby plan is meant for **non-commercial** use under its terms. Free alternatives that allow business use are Cloudflare and Netlify; Vercel Pro is the paid route.

➜ Your input: Stay on Vercel like the other tools, or move this one?

✅ **Decided: Vercel, like the other tools.** Known trade-off: the free Hobby plan's terms are for non-commercial use; moving to Pro later is an option if needed.

### 8c. QC photos
Options: Cloudflare R2 (10 GB free), a Google Drive folder via the existing service account, or Vercel Blob (Ratecard already used it).

➜ Your input:

✅ **Decided: Google Drive folder**, using the same service account as the vendor sheet. Covers vendor label photos on arrival and optional QC photos; photos are shrunk on the phone before upload.
⚠️ **Setup note:** Google service accounts have no Drive storage of their own, so uploads into a normal "My Drive" folder fail. The folder needs to be in a **Shared Drive** (available on Google Workspace) with the service account added as a member.

### 8d. Repo visibility
The PO tool's repo is public, which is why vendor data is kept out of git. Is **Ops_inventory** public or private? If public, the same care applies (no vendor details, no keys in the repo).

➜ Your input:

✅ **Public.** Same rules as the PO tool: no vendor details, keys, `.env` files or real data in the repo; seed data stays gitignored.

---

## 9. Possible order of work (to discuss)

One way to slice it. Happy to reorder:

1. **Setup:** repo, database, logins with 3 roles, vendor sheet + catalog connected
2. **Inventory:** inward with batch codes, packing runs, FIFO, loss check, batch history
3. **Hampers + QC:** hamper log from presets, QC queue with checklist/photo, notifications
4. **Insights:** dashboards, trace search, complaint log, exports, printable labels

Running the app side by side with the current paper process for a week or two before switching over could catch gaps.

➜ Your input: Is this the right order, or are hampers + QC more urgent than inventory (e.g. for festive season)?

✅ **Decided: build everything, then launch.** All parts (setup, inward, packing, hampers + QC, dispatch, the four admin views) are built and tested before anyone uses it. The parallel run alongside paper is still a suggestion to discuss before go-live.

---

## 9A. Modules, so several people can build in parallel (proposal, 28 Nov)

✅ **Confirmed 28 Nov:** the modules are for splitting the build between **2 developers**, in **Next.js** (same as PO Card Generator and B2B Ratecard).

Everything below is a **proposal for you to edit**: module names, boundaries and who owns what.

### The pieces

| # | Module | What it covers | Owns (tables / screens) | Needs from others |
|---|---|---|---|---|
| **M0** | **Foundation** | Repo setup, Neon database + migrations, phone-first app shell and shared UI pieces, API conventions, the **event log** other modules write to, seed/demo data, CI | `events`, `audit_log`; app shell, nav, shared components | Nothing (goes first) |
| **M1** | **Login & roles** | Sign-in against the **shared logins sheet** (copied `pinVault.js`, same `PIN_PEPPER`), register/reset screens following the shared rules, sessions, Ops Inventory roles (Operator / QC / Admin), "who am I" for every other module | `ops_roles` (username → role in this app); login, register, reset screens | M0 |
| **M2** | **Master data** | Read-only links to the **Ratecard** (flavours, pack sizes, shelf life, box presets, add-ons), the **vendor sheet** (SUP codes) and the **PO tool** (open POs). The **flavour code list** (Appendix A) with "suggest code → admin confirms" | `flavour_codes`; master data cache; admin "codes" screen | M0 |
| **M3** | **Inward** | Register a bulk lot, **batch code generator** (`PR07-00042`, one global counter), vendor best-before, label photo, optional PO link, **admin accept / hold / reject** | `batches`, `batch_counter`, stock ledger entries for inward; inward form, pending-check list | M1, M2, M7 (photos) |
| **M4** | **Packing** | Packing runs with **soft FIFO by arrival date (reason needed to skip)**, two-batch runs (dip + chips/sticks), leftover weighing, **loss > 1% flag**, run codes (`PR07-00042-03`), **packed-bag stock** per SKU | `packing_runs`, `packing_run_sources`, `packed_stock` ledger; pack screen | M3 (batches), M2 (pack sizes) |
| **M5** | **Hampers & QC** | Hamper batches from **box presets (editable)**, item-limit warning with reason, **carton FIFO** (soft), QC queue with sample count + "contents match" check, optional photo, reject → packer (whole batch or chosen hampers), resubmit | `hampers`, `hamper_items`, `qc_reviews`; hamper log, QC queue screens | M4 (packed stock), M2 (presets), M7 |
| **M6** | **Dispatch** | Admin logs dispatch of **QC-approved hampers + loose cartons**: customer/order ref, courier + tracking, invoice no.; cartons come off packed stock | `dispatches`, `dispatch_lines`; dispatch screen | M5, M4 |
| **M7** | **Notifications & photos** | In-app bell + **phone push**; turns events from other modules into notifications (QC on submit, packer on approve/reject, admin on rejects, loss, FIFO skips, pending arrivals). Photo upload to the **Google Shared Drive** (shrunk on the phone first) | `notifications`, `push_subscriptions`; bell, push setup | M0, M1 |
| **M8** | **Admin views** | The four day-one views: **stock & batch age**, **trace search** (complaint → hamper/carton → run → batch → vendor → who packed/QC'd), **alerts & flags**, **daily output** | Read-only views over everyone's tables; admin dashboard screens | Reads M3–M6 (can start early on seed data) |

### How they fit together

```mermaid
flowchart LR
    M0[M0 Foundation] --> M1[M1 Login & roles]
    M0 --> M2[M2 Master data]
    M0 --> M7[M7 Notifications & photos]
    M1 --> M3[M3 Inward]
    M2 --> M3
    M7 --> M3
    M3 --> M4[M4 Packing]
    M2 --> M4
    M4 --> M5[M5 Hampers & QC]
    M2 --> M5
    M5 --> M6[M6 Dispatch]
    M4 --> M6
    M3 -. reads .-> M8[M8 Admin views]
    M4 -. reads .-> M8
    M5 -. reads .-> M8
    M6 -. reads .-> M8
```

### Rules that keep parallel work from colliding (proposal)

1. **Each module owns its own tables and folder.** Only the owner writes to them. Others read through a small function the owner provides (e.g. `getOldestOpenBatch(flavour)` from M3).
2. **The database shape is agreed up front** in M0. Each module adds its tables in its own migration file, so two people never edit the same schema file.
3. **Modules talk through the event log, not through each other's code.** For example, M5 writes "hamper batch submitted" and M7 decides who to notify. The notification rules can then change without touching hamper code.
4. **Shared seed data from day one.** M0 ships demo batches, runs and hampers, so M4–M8 can start before the modules ahead of them are finished.
5. **One module per branch / PR**, reviewed by someone from a neighbouring module.

### Two-developer split (✅ agreed 28 Nov)

The nine modules grouped into two tracks, balanced roughly by size, with each track owning a clear part of the flow:

| | **Track A: Stock flow** | **Track B: People, hampers & dispatch** |
|---|---|---|
| Modules | M0 Foundation → M2 Master data → M3 Inward → M4 Packing → M8 Admin views | M1 Login & roles → M7 Notifications & photos → M5 Hampers & QC → M6 Dispatch |
| Starts with | M0 (app shell, database, event log, seed data). Short, and B is blocked on it only for the shell | M1 (login against the shared sheet). Most of it is sheet + `pinVault.js` logic that doesn't need M0's shell |
| Hand-offs | Gives B: packed-stock functions (M4) and master data (M2: box presets, flavours) | Gives A: "who am I" + role checks (M1), photo upload + notify (M7) |
| Ends with | M8 admin views, which read everyone's tables | M6 dispatch |

Where the two tracks meet: **packed stock** (A's M4 writes it, B's M5/M6 take from it). That interface (`addPackedStock`, `takePackedStock`, `getOldestPackedRun(sku)`) should be agreed in M0, so B can build hampers against seed data before M4 is finished.

✅ **Split agreed.** Still open: which developer takes Track A and which takes Track B.

### Suggested build waves

| Wave | Modules | Can run in parallel? |
|---|---|---|
| 0 | A: M0 Foundation · B: M1 sheet logic | Mostly (B only needs M0 for the app shell) |
| 1 | A: M2 · B: M1, M7 | Yes |
| 2 | A: M3, M4 · B: M5, M6 | Yes. B builds on seed data and switches to real data as M4 lands |
| 3 | A: M8 · B: polish, test the full flow end to end | Yes |
| Launch | Everything together | Per decision 9 (build everything, then launch) |

➜ Your input: see the new questions in the answer sheet (7b–7d, 9A-1 to 9A-4).

---

## 10. Answer sheet (all questions in one place)

| # | Question | Answer |
|---|---|---|
| 0 | Anything missing from the summary? Other floor steps to track? | Add Dispatch (section 4A) |
| 1a | Read catalog + hamper presets from Ratecard, or keep own copy? | Read from Ratecard |
| 1b | Link inward to PO numbers? | Yes, optional |
| 1c | Start hamper jobs from saved hamper rate cards? | No: start from a box preset, editable (see 4a) |
| 2a | Batch code letters mean? Number per prefix or global? Yearly reset? | `PR07-00042`: letters = flavour, number global, never resets. Final flavour codes (81) in Appendix A |
| 2b | Bulk lot = one catalog item, or several? | One flavour (or one part: dip / biscuit sticks) per lot |
| 2c | Extra fields on arrival? | Vendor's best-before, label photo; admin accepts/holds/rejects |
| 3a | FIFO by arrival, MFG, or best-before? | Arrival date |
| 3b | Hard block / soft with reason / warning only? | Soft, reason needed |
| 3c | Leftover weighed? Alert threshold for loss? | Always weighed. Alert admin above 1% loss |
| 3d | Packing-run code on bags? | On the carton only, `PR07-00042-03` format. Two-part products use the dip batch |
| 3e | Track packed-bag stock too? | Yes, and hampers use oldest packed cartons first (soft, reason needed) |
| 4a | Where hamper jobs come from | Box preset, editable; over the item limit allowed with a reason |
| 4b | One hamper vs batch of hampers per entry; QC every box or sample? | Batch per entry; QC picks the sample size; on fail QC sends back whole batch or specific hampers |
| 4c | QC checklist; photo mandatory? | Photo optional. Checklist: contents match |
| 4d | Rejection flow | Back to packer, admin alerted |
| 4A | Dispatch: who logs, what's recorded, approved-only? | Admin logs; customer/order ref, courier + tracking, invoice; approved hampers + loose cartons (no QC for cartons) |
| 5 | Who gets notified, which channel | In-app bell + phone push |
| 6 | Day-one admin views | Stock & batch age, trace search, alerts & flags, daily output |
| 7 | Head count, devices, login style | 5–15 people, own phones; shared logins sheet, 6+ char passwords, ops/admin sign in, app roles from a new tab |
| 8a | Atlas or Neon | Neon |
| 7b | Password length now that we use the shared sheet (6+ required) | Shared rule: 6–100 characters |
| 7c | How to mark Operator / QC / Admin for this app without breaking other dashboards | New tab in the logins spreadsheet (you'll create it). Not in it → blocked |
| 7d | Who can sign in: whole sheet, or only people given an Ops Inventory role | Everyone with ops / admin / master-admin |
| 9A-1 | Is "modules" about developers building in parallel? | Yes |
| 9A-2 | How many developers, and who owns which module | 2 developers: tracks A and B (section 9A) |
| 9A-3 | App framework: Next.js (like PO tool + Ratecard) or Vite + Vercel functions (like Ops x B2B Dashboard) | Next.js |
| 9A-4 | Module list and boundaries OK? | Yes (agreed with the split) |
| 9A-5 | Two-track split OK? Who takes Track A / Track B? | Split agreed. Names per track TBD |
| 8b | Hosting | Vercel |
| 8c | Photo storage | Google Drive (Shared Drive) via service account |
| 8d | Repo public or private | Public |
| 9 | Order of work | Build everything, then launch |

---

## Appendix A — Draft flavour codes (for review)

**Status:** accepted 27 Nov (built from the B2B Ratecard catalog). **81 codes, all unique**: one per flavour, plus `BS` for biscuit sticks. Standard and single-serve packs of the same flavour share a code, because the code identifies the bulk lot, not the bag size.

**How the letters were picked:** first letter = the flavour, second letter = the product line where possible, for example `PR` = **P**eri Peri **R**agi, `CM` = **C**heddar Cheese **M**akhana. The second letter by line: R ragi chips, Q quinoa, J jowar puffs, W jo**w**ar chips, G multi**g**rain, F millet **f**ingers, H c**h**ickpea popped chips, K chickpea puffs, M makhana, C chikki/cashews, A almonds, L chak**l**i, N pea**n**uts, D dipsters, O c**o**okies, S spreads. Where that clashed, I picked the nearest readable alternative (noted in the table).

**Answered 27 Nov:**
- Both name pairs are the same flavour: the Millet Fingers pair uses `CF`, the Chakli pair uses `CL`.
- **Every line arrives in bulk**, including nut jars, spreads, chocolates, kunafa, dipsters and cookies. All 80 flavours need batch codes.
- New flavours: **the app suggests a free code from the name, and admin confirms it.** Codes are never reused.

- **Codes accepted as drafted** (27 Nov).
- **Large Dipsters arrive as two separate bulk items**, dip and ragi chips, and are put together while packing. So `SD` and `JD` now mean the **dips themselves** (Spicy Mayo Dip, Cheesy Jalapeño Dip). The chips come from a ragi chip batch (`JR` / `PR`). One Large Dipster packing run therefore **uses two batches** (one dip batch + one chip batch), and the packing-run record must allow several source batches.

- **Sweet Dipsters and Baked Pizza Sticks also arrive as separate parts** (27 Nov). The 5 sweet dipster codes (`PD` `HD` `CD` `AD` `VD`) now mean the dips only. The biscuit sticks get a new code, **`BS`**, and `PZ` now means the pizza sticks only. That makes **81 codes**, still all unique.

- **One biscuit stick for all 5 sweet dipsters** → single code `BS`.
- **Pizza sticks use the same Cheesy Jalapeño Dip as the Large Dipster** → both draw from `JD` batches.

**Flavour code list: final (81 codes).**

**Original questions:**
1. Change any code that doesn't feel right. Floor staff will be writing and reading these.
2. Answer the ⚠️ rows: are those the same flavour or different ones?
3. Mark the flavours that **never arrive in bulk** (e.g. nut jars, spreads, chocolates, kunafa may come pre-packed). Those may not need a batch code, or may need a different inward flow.
4. Large Dipsters contain ragi chips: should their chips come from a ragi chip batch (`JR`/`PR`), or do they arrive as a finished product?
5. New flavours later: who assigns a code (admin in the app?), and should retired codes ever be reused? (My suggestion: never reuse, so old batch codes stay unambiguous.)

| Code | Flavour (catalog name) | Category | Note |
|---|---|---|---|
| `PR` | Peri Peri Ragi Chips | Ragi Chips |  |
| `CR` | Chatpata Crunch Ragi Chips | Ragi Chips |  |
| `JR` | Jalapeno Ragi Chips | Ragi Chips | Spelled "Jalapeño" on the 20 g pack |
| `DR` | Desi Masala Ragi Chips | Ragi Chips |  |
| `SQ` | Sriracha Quinoa Puffs | Quinoa Puffs |  |
| `FQ` | Flaming Hot Cheese Quinoa Puffs | Quinoa Puffs |  |
| `DQ` | Dahi Papdi Chaat Quinoa Puffs | Quinoa Puffs |  |
| `DJ` | Desi Masala Jowar Puffs | Jowar Puffs |  |
| `NJ` | Nacho Cheese Jowar Puffs | Jowar Puffs |  |
| `CJ` | Cream & Onion Jowar Puffs | Jowar Puffs |  |
| `KJ` | Korean BBQ Jowar Puffs | Jowar Puffs |  |
| `DK` | Cheese Dosa Khakra | Khakra |  |
| `CF` | Cheddar Cheese Millet Fingers | Millet Fingers | ✅ Same flavour as the 20 g "Cheese Millet Finger" (one code) |
| `MF` | Chatpata Masala Millet Fingers | Millet Fingers | 20 g pack only |
| `SG` | Sour Cream & Onion Multigrain Chips | Multigrain Chips |  |
| `BG` | Smoky Bbq Multigrain Chips | Multigrain Chips |  |
| `HG` | Cheese & Herbs Multigrain Chips | Multigrain Chips |  |
| `CW` | Cheddar Cheese Jowar Chips | Jowar Chips |  |
| `SW` | Sweet Chilli Jowar Chips | Jowar Chips |  |
| `MW` | Chatpata Masala Jowar Chips | Jowar Chips |  |
| `PB` | Protein Pudina Bhujia | Protein Snacks |  |
| `MB` | Protein Masala Bhujia | Protein Snacks |  |
| `TP` | Thai Chilli Protein Popped Chips | Protein Snacks |  |
| `PP` | Pani Puri Protein Popped Chips | Protein Snacks |  |
| `MJ` | Roasted Moong Jor | Protein Snacks |  |
| `KH` | Korean BBQ Chickpea Popped Chips | Popped Chips |  |
| `GH` | Garlic Bread Chickpea Popped Chips | Popped Chips |  |
| `TH` | Truffle Chickpea Popped Chips | Popped Chips |  |
| `HH` | Himalayan Pink Salt & Pepper Popped Chips | Popped Chips |  |
| `TQ` | Thai Chilli Quinoa Chia Popped Chips | Popped Chips | Quinoa base, so Q like the quinoa puffs |
| `LK` | Lime & Sriracha Chickpea Puffs | Chickpea Puffs |  |
| `TK` | Tangy Tomato Chickpea Puffs | Chickpea Puffs |  |
| `HK` | Herb & Cheese Chickpea Puffs | Chickpea Puffs |  |
| `BC` | Salted Banana Chips | Indian Snacks |  |
| `MS` | Baked Mini Samosas | Indian Snacks |  |
| `PM` | Pudina Makhana | Makhanas |  |
| `CM` | Cheddar Cheese Makhana | Makhanas |  |
| `BM` | Bombay Chaat Makhana | Makhanas |  |
| `PC` | Peanut Chikki | Chikkis |  |
| `VC` | Vanilla & Seeds Chikki | Chikkis |  |
| `CC` | Coconut Chikki | Chikkis |  |
| `SL` | Sweet Chilli Protien Chakli | Chakli | Spelled "Protein" on the 20 g pack |
| `CL` | Cheddar Cheese Protien Chakli | Chakli | ✅ Same flavour as the 20 g "Cheese Protein Chakli" (one code) |
| `TN` | Truffle Peanuts | Peanuts |  |
| `KN` | Korean BBQ Peanuts | Peanuts |  |
| `HN` | Himalayan Pink Salt Peanuts | Peanuts |  |
| `PD` | Pistachio Dip with Biscuit Sticks | Sweet Dipsters | Dip only; sticks come from a `BS` batch |
| `HD` | Hazelnut Dip with Biscuit Sticks | Sweet Dipsters | Dip only; sticks come from a `BS` batch |
| `CD` | Chocolatey Dip with Biscuit Sticks | Sweet Dipsters | Dip only; sticks come from a `BS` batch |
| `AD` | Caramel Dip with Biscuit Sticks | Sweet Dipsters | A = cArAmel (C is taken); Dip only; sticks come from a `BS` batch |
| `VD` | Vanilla Creme Dip with Biscuit Sticks | Sweet Dipsters | Dip only; sticks come from a `BS` batch |
| `BS` | Biscuit Sticks (for all Sweet Dipsters) | Sweet Dipsters | **New**, a part rather than a sellable item. Confirmed: one stick type for all 5 dips |
| `SD` | Spicy Mayo Dip (for Spicy Mayo Dip with Jalapeño Ragi Chips) | Large Dipsters | Dip only; chips come from a `JR` batch |
| `JD` | Cheesy Jalapeño Dip (for Cheesy Jalapeño Dip with Piri Piri Ragi Chips, and Baked Pizza Sticks) | Large Dipsters | Dip only; chips come from a `PR` batch. Same dip also used with pizza sticks (`PZ`) |
| `PZ` | Baked Pizza Sticks (for Baked pizza Sticks with a Chessy Jalapeno Dip) | Baked Pizza Sticks | Sticks only; dip comes from a `JD` batch (confirmed) |
| `AO` | Almond Cookies | Cookies |  |
| `CO` | Coffee Cookies | Cookies |  |
| `GO` | Ginger Snap Cookies | Cookies |  |
| `DO` | Dark Chocolate & Beetroot Cookies | Cookies |  |
| `AS` | Salted Caramel Spread | Healthy Spreads |  |
| `PS` | Pistachio Spread | Healthy Spreads |  |
| `CS` | Chocolate Spread | Healthy Spreads |  |
| `VS` | Vanilla Creme Spread | Healthy Spreads |  |
| `HS` | Hazelnut Spread | Healthy Spreads |  |
| `JB` | Jowar Bhakarwadi | Bhakarwadi |  |
| `KF` | Kunafa Chocolate Bites - Box of 6 | Kunafa |  |
| `QC` | Quinoa crispies | Diwali Special |  |
| `RC` | Ragi chocolate | Diwali Special |  |
| `PF` | Chocolate Peanut Fudge | Diwali Special |  |
| `SC` | Salted Cashews | Nut Jars |  |
| `GC` | Garlic & Herbs Cashews | Nut Jars |  |
| `KC` | Kimchi Cashews | Nut Jars |  |
| `TC` | Truffle Cashews | Nut Jars |  |
| `SA` | Salted Almonds | Nut Jars |  |
| `CA` | Salted Caramel Almonds | Nut Jars |  |
| `HA` | Honey & Sesame Almonds | Nut Jars |  |
| `BA` | Smoked Barbeque Almonds | Nut Jars | B = Barbeque |
| `TM` | Tiramisu Milk Chocolate | Healthy Chocolates |  |
| `RM` | Rice Crispies Milk Chocolate | Healthy Chocolates |  |
| `AM` | Roasted Almond Milk Chocolate | Healthy Chocolates |  |
| `DM` | Classic Dark Milk Chocolate | Healthy Chocolates |  |
