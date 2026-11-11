# PeriodontalIQ publication-readiness audit

Status: **BLOCKED pending the reviews below.** The approved six-file documentation/publication-tool changes have been applied. This is a source/release preparation audit, not a claim that GitHub publication, legal clearance or clean-machine installation has occurred. No original reports, application code, trained models or installer binaries were edited or rebuilt.

## Scope and source candidate

The source upload must include LICENSE, README.md, PUBLICATION_SAFETY.md and THIRD_PARTY_NOTICES.md. Internal approval statuses are confined to this report and the manifest; the public README contains attribution and research-only disclaimers without internal approval labels. The five exact report originals are prospective files held for review, not automatically cleared upload files. Other PDFs, standalone checkpoints, private records, environments, caches, build outputs and unrelated internal artifacts remain excluded.

The manifest records every prospective file, its hash and its publication status. It separates source text that passes static checks, assets requiring approval and the prospective installer Release asset. The README is held with the reports because uploading its report links without the linked PDFs would create broken public links. No files are silently omitted from the candidate.

The actual folder is named `Reports/`, with a capital R; the third PDF's filename begins with lowercase `sample`. README links preserve that case and encode spaces.

## PDF inventory and review

| Exact relative filename | Bytes | Pages | Remaining publication review (privacy complete) |
| --- | ---: | ---: | --- |
| `Reports/Sample case report 1.pdf` | 137347 | 2 | Standalone research disclaimer |
| `Reports/Sample case report 2.pdf` | 177049 | 2 | Saved revision and standalone research disclaimer |
| `Reports/sample case report 3.pdf` | 151539 | 2 | Standalone research disclaimer |
| `Reports/Sample case report 4.pdf` | 211195 | 2 | Saved revision and standalone research disclaimer |
| `Reports/Sample case report 5.pdf` | 95182 | 1 | Saved revision and standalone research disclaimer |

All five opened and all nine pages rendered successfully in memory. The originals were not redacted, regenerated or edited. PDFs were produced by Microsoft Print To PDF, with title PeriodontalIQ, blank Author metadata and creation/modification timestamps. No XMP, embedded attachments, external links, JavaScript or launch actions were found. No visible patient names or personal paths were observed in the rendered pages. Privacy review is COMPLETE for all five reports as of 2026-11-11, based on the owner's personal review confirming no patient names or personally identifying information and the metadata inspection finding no identifying metadata concerns. All five SHA-256 hashes remain unchanged. Anonymized DenPAR radiographs and internal application case IDs are not privacy blockers.

The PDFs are rasterized: ordinary text extraction yields essentially no text. Each visibly contains a radiograph, landmark/measurement overlays, an application case ID, a pseudonymous patient ID and an X-ray date. The heading says Research Results, but no explicit research-only/non-clinically-validated disclaimer was visible on any of the nine pages. A README disclaimer does not change the standalone PDFs.

Saved local case/approval records were found for all five displayed case IDs. Printed measurement sequences in reports 1 and 3 match checked saved research-report revisions. Reports 2, 4 and 5 do not exactly match the saved revisions checked; those may reflect another revision or an unsaved calculation, but their provenance needs confirmation. This is not a finding of fabrication. No measurement values, corrections or clinical descriptions were invented.

The official Zenodo record confirms the publication citation, and the publisher's Data Records section identifies the DenPAR dataset as CC BY 4.0; the article has separate terms. The README and third-party notices contain the official citation, dataset source, CC BY 4.0 link and attribution for the added overlays/measurements. The owner confirms that all five report radiographs are sourced from DenPAR. Dataset provenance is recorded as owner-confirmed and the documented attribution is present; no additional privacy hold is imposed solely for the radiographs or internal application case IDs.

Remaining report reviews are separate from completed privacy clearance: reports 2, 4 and 5 need saved-revision reconciliation; all five need a decision on the standalone research-only/non-clinically-validated disclaimer because the unchanged PDFs only say Research Results. The README disclaimer is already present. These issues are not findings of personal-information exposure, nor are they automatically resolved by privacy clearance. The MIT License covers original source code; DenPAR radiographs remain under CC BY 4.0.

## Installer evidence and limits

The existing installer is 953,614,650 bytes. Its archive inventory includes all three model files:

- model1_maskrcnn.pth: 366,607,935 bytes
- model2_cej_apex.pt: 294,385,137 bytes
- model3_bone_level.pt: 98,247,807 bytes

Their archived sizes/CRCs match the existing local originals. The archive includes the frontend index/assets, backend and embedded Python executable/runtime. The integrity test returned exit code 0; the archive tool noted data after the embedded archive, consistent with its self-extracting installer layout. During the earlier archive audit, the installer was not executed, installed, extracted to disk or rebuilt. The owner now reports successfully installing and running the Windows installer on their own computer. This is owner-reported local installation/run evidence, not independent clean-machine testing; no installer retest was performed for this documentation update.

The actual archived launcher/pipeline/bootstrap text was read into memory. Model paths derive from the packaged runtime directory; they do not require a personal absolute model directory. Profile data uses Local AppData. Some bootstrap denylist code contains development-directory strings; these are not model path dependencies but remain an internal-path disclosure review item. The unpacked desktop copy differs in four application files, so it was not assumed to be identical to this installer; the relevant actual installer text was checked directly.

No database, environment/credential file or private case/report-directory entries were identified in the archive inventory. Selected application text scans found no known credential formats. This is not a complete content/security certification of all 17,352 regular archive members. The bundled dependency tree contains 2,233 entries under test-fixture directories; their necessity and notices need release review.

The installer is unsigned. Its size fits GitHub's documented under-2-GiB per-asset limit, but model redistribution rights, dependency/asset notices, content/security review and independent clean-machine testing are unresolved. It is a prospective separate GitHub Release asset only, not a source commit or pip payload. No installer publication, clean-machine success or legal clearance is claimed.

## Verification record and targeted final checks

- All 17 existing Python regression tests passed using the existing desktop Python 3.10 runtime and synthetic temporary test data. No inference/models were loaded. This does not replace a fresh Python 3.12 pip-install check.
- Frontend lint passed with zero errors and the same three hook-dependency warnings. Application behavior was not changed to silence them.
- The pre-change source selection contained 219 files and passed the existing credential-pattern scan; no personal-path candidates were found in its text. The updated manifest contains 227 prospective files: 189 source-check-passed files and 38 held/review items, including LICENSE in the source selection and all five unchanged reports in the held list.
- Installer integrity, archived model/component inventory and portable path checks passed with the limits above.
- No previously successful Python tests, lint/build checks or installer inspections were repeated during application of this approved diff. Targeted syntax, README-link, exact PDF/hash allowlist, package-content guard and manifest-consistency checks are used for these non-runtime changes. Fresh production/package builds and installation checks were not run in this pass.
- No root Git metadata or verified remote/release URL is available for auditing remote history or proving public distribution.

## Remaining blockers and upload categories

**Source text/configuration:** LICENSE, source code, tests, build configuration and reviewed documentation can be proposed for source upload after the complete manifest is reviewed. Static checks do not waive third-party obligations or clear remote history.

**Requires further approval:** standalone disclaimer review for all five PDF reports and saved-revision reconciliation for reports 2, 4 and 5 (privacy review complete); research radiographs, precomputed demo data, screenshots and other flagged media; the README while its linked reports remain withheld; and the installer as a separate Release asset.

**Never include in source/pip:** standalone trained weights, installer binaries, private patient/case data, credentials, unrelated PDFs, environments, caches and generated build outputs.

The existing `*.pdf` Git ignore rule remains in force. These reports are recognized as prospective review files, not silently force-added or declared safe. No PDF ignore exception is proposed before the remaining publication reviews are completed. The MIT License applies to original PeriodontalIQ source, not automatically to report radiographs, checkpoints or other third-party materials.

## Exact approved file changes

Modified:
- README.md: insert Sample Analysis Reports and the supplied DenPAR Dataset Attribution section; preserve all prior content and the License/model policy sections; keep internal review statuses out of the public README.
- THIRD_PARTY_NOTICES.md: replace outdated license-selection text with the actual MIT source license; add the same official DenPAR citation/source/CC BY 4.0 attribution and retain existing restrictions.
- tools/prepare_publication.py: include LICENSE; pin the five exact PDFs by path and hash; hold them explicitly; preserve checkpoint/credential/private-file exclusions; separate prospective installer Release metadata; refuse upload staging while reports are uncleared.
- tools/check_source.py: decode percent-encoded local link paths so filenames with spaces are checked correctly.

New:
- PUBLICATION_READINESS.md: this audit and unresolved blockers.
- PUBLICATION_MANIFEST.json: generated exact prospective file/status/hash list, not an authorization to upload held items.

No application code, original PDF, trained checkpoint, dataset, installer binary or existing MIT License was changed. No files were deleted, committed, pushed or published by this task.

## Approved PDF assessment update — 2026-11-11

- Privacy review: COMPLETE for all five original PDFs, based on the owner confirmation and metadata inspection described above.
- DenPAR source: owner-confirmed; citation, source/license link and modification attribution are documented in README.md and THIRD_PARTY_NOTICES.md.
- Saved revisions: reports 1 and 3 match checked revisions; reconciliation remains pending for reports 2, 4 and 5. Prior revision findings are retained without repeating successful checks.
- Standalone research-disclaimer review: pending for all five; no PDF contents have been changed.
- Updated only this assessment, PUBLICATION_MANIFEST.json and tools/prepare_publication.py. The generator records these separate review dimensions and retains the exact PDF hash allowlist, source/pip checkpoint and installer exclusions, and unresolved-review staging guard.
- No application code, models, datasets, installer files or PDF originals were changed. No Git or publication operations were performed.

## Targeted final documentation correction

- Corrected the README license wording to confirm MIT licensing of original source code while retaining third-party restrictions.
- Updated third-party notices to record all five PDF privacy reviews COMPLETE and DenPAR CC BY 4.0 redistribution terms; revision/disclaimer reviews remain separate and pending.
- Owner-reported Windows installer installation and run on the owner's computer: SUCCESSFUL. Independent clean-machine testing, redistribution-rights clearance and the remaining installer release reviews are still pending.
- Refreshed the existing manifest's targeted documentation/tool/LICENSE entries and verified the five unchanged PDF hash pins using the existing publication script's targeted refresh mode. No source-content scan, PDF inspection, installer access, tests, builds or internet research was performed.
- The refresh preserves the existing candidate file list and prior source-check results; it is not a fresh full-folder or source-security audit. No new files are discovered in this mode.
