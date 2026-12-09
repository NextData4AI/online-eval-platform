<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Keep human review validation in the browser-safe eval-review module so draft saving and completed-review submission share the same score rules.
- Import human and AI spreadsheet columns separately and retain source rows for export so filling human fields never overwrites imported AI results or conversation data.
- Keep answer and execution scores separate, persist each record's human score scale, and normalize totals by applicable weights so legacy imports and non-applicable execution dimensions remain comparable.
- Read translated conversation fields separately from original fields and never present untranslated source text as a Chinese translation.
- Translate only after the user opens Chinese conversation details, consume Gateway text streams to completion on the server, and cache completed translations on the existing record to avoid repeated inference on reload.
- Keep case-curation eligibility and patches in the browser-safe eval-curation module; the divergence page opens curation only after saving adjudication so case selection follows the persisted final conclusion.
- Keep overview aggregation and filtering in the browser-safe eval-overview module; exclude drafts and missing scores from human averages and normalize mixed score scales for dimension charts.
- Keep annotation-mode locking, human–machine relation, dataset placement and evaluator-accuracy stats in the browser-safe eval-dataset module; relation and placement are derived on read, never stored, so they cannot drift from the saved conclusions.
- Persist explicit dataset selections separately from derived placement in eval-dataset, and share one selector across post-review and dataset detail flows; legacy inferred placement is never treated as a manual selection.
- Derive post-review curation priorities and repair guidance in eval-dataset from saved conclusions; display them in the shared selector without changing explicit selections or creating repair tasks.
- Gate the current independent-only review entry with eval-dataset eligibility; retain legacy mode metadata, and make completed or machine-exposed records read-only to prevent relabeling influenced judgments as independent.
- Keep queue membership, priority signals, independent feedback quotas with legacy quota migration, and the tiered auto-sampling order in the browser-safe eval-sampling module; the review queue reads only queued records and never shows the sampling source, so independent annotation cannot infer machine scores.
- Explicit queue membership overrides legacy inference from reviews or drafts; one-time local queue returns retain all record data and a backup, with a completion marker so future sampling survives reloads.
- Derive overview labels from feedback signals and current machine scores in eval-sampling, filtering retired signals; keep sampling provenance separate from score labels and map legacy priority sources for display; reuse the session detail dialog's machine-only mode so overview inspection never exposes human editing controls.

- Keep direct shared-queue patches in browser-safe eval-queue for manual, automatic and detail entry points; preserve legacy ownership fields without using them to restrict queue or dataset reads, and never fabricate reviewer identities.
- Keep the admin frame and evaluation-center navigation in AppShell while preserving the three existing route URLs; this changes presentation without breaking saved links or evaluation flows. Unconnected host modules stay disabled instead of opening fabricated pages.
- Share the presentation operator through eval-operator and snapshot its display name only on completed review submission; saved reviewer names must not change with the header, and this identity never grants permissions.
- Apply user-confirmed historical reviewer corrections once in eval-store with a backup and a bounded completed-record count; this prevents future imports or submissions from being relabeled.
- Keep calibration progress separate from dataset membership and human–machine agreement; display only a recorded calibration status so selection never implies completed calibration.
- Apply uploaded historical human batches once with a stable identity and storage backup; merge only into matching unreviewed records and preserve existing completed reviews and machine data. Flag missing machine results and exclude them from machine statistics, comparisons and sampling instead of treating them as zero scores.
