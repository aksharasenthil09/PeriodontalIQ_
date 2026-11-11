# PeriodontalIQ — Third-Party Notices and Attribution

This document identifies external datasets, frameworks, software and possible research-code influences used or referenced in PeriodontalIQ. **It is an attribution and rights-review record, not a declaration that all redistribution permissions have been obtained.**

## Dataset

- **DenPAR** is an external dental radiograph research dataset used in project development. The project documentation describes IOPA radiographs. The owner confirms that the sample report radiographs are sourced from DenPAR. The official citation, dataset source, CC BY 4.0 license link and added-overlay attribution are recorded below and in README.md.
- The dataset paper describes the dataset as available under **CC BY 4.0**, while the article and its figures may have different terms. A dataset license does not automatically authorize reuse of article figures, unrelated code or every derived artifact.
- References: [DenPAR dataset paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC12494692/) and [Zenodo record](https://zenodo.org/records/16645076).
- DenPAR dataset materials may be redistributed under CC BY 4.0 with the required attribution, license link and indication of modifications. Separate permission is not required solely because a radiograph is from DenPAR. Separately credited or restricted third-party materials retain their applicable terms; do not assume the dataset license covers unrelated assets. Inclusion must still respect privacy and the documented publication scope.

### DenPAR Dataset Attribution

Rasnayaka, S., Leuke Bandara, D., Jayasundara, A. et al. (2025). DenPAR: Annotated Intra-Oral Periapical Radiographs Dataset for Machine Learning. *Scientific Data, 12*, 1615. [https://doi.org/10.1038/s41597-025-05906-9](https://doi.org/10.1038/s41597-025-05906-9)

**Dataset source:** [https://zenodo.org/records/16645076](https://zenodo.org/records/16645076)

**Dataset license:** [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)

The original radiographs in the sample PDF reports are credited to the DenPAR dataset creators. PeriodontalIQ adds AI-generated anatomical landmark annotations, overlays and geometric bone-level measurement visualizations. These additions do not transfer ownership of the original images or relicense them under MIT. DenPAR radiographs remain licensed under CC BY 4.0; the article and any separately credited third-party materials retain their own applicable terms.

Privacy review is COMPLETE for all five sample PDF reports, based on the owner's personal review confirming no patient names or personally identifying information and the recorded metadata inspection. DenPAR provenance is owner-confirmed. Separate publication reviews remain: saved-revision reconciliation for reports 2, 4 and 5, and standalone research-disclaimer review for all five. Privacy completion and attribution do not automatically resolve those issues.

## Software dependencies

The project source uses or references third-party components including:

| Area | Main components |
| --- | --- |
| AI and image processing | PyTorch, torchvision, NumPy, SciPy, Pillow |
| Local backend | FastAPI, Pydantic, python-multipart, Uvicorn |
| Frontend | React, TypeScript, Vite, Tailwind CSS, Radix UI/shadcn-style components, Lucide, TanStack Query, React Router, jsPDF |
| Packaged desktop application | Electron/Chromium and a bundled Python/ML runtime, where included in the installer |

The exact package versions, licenses, attribution requirements and any bundled license texts should be reviewed using the dependency manifests and **actual release package**. The existence of a dependency in a manifest does not prove that its license terms have been fully audited.

A prior local review recorded six npm dependency entries without a `license` metadata field. Missing lockfile metadata **does not mean those packages lack licenses**; their upstream license texts must be checked. Python dependency versions were not fully pinned in the reviewed source preparation.

## Project contributions

PeriodontalIQ includes student-led research and application integration, with dental-professional feedback. Third-party libraries, datasets, external research and any adapted code should not be represented as original work. The names, letters or quotations of collaborators should be published only with permission. 

## Model checkpoints and installer distribution

Trained checkpoint files and the Windows installer are distinct from the source repository. Before publishing either, confirm:

1. Who trained or contributed to each checkpoint and whether the model or underlying code imposes redistribution conditions.
2. Whether dataset terms and any incorporated third-party materials permit the proposed distribution.
3. That the packaged Electron, Python, PyTorch and other runtimes include applicable notices and license texts.
4. That no patient information, private radiographs, case snapshots, logs, credentials or sensitive metadata are included.

The original PeriodontalIQ source code is licensed under the MIT License, copyright © 2026 Akshara Senthil. See [LICENSE](LICENSE) for the complete license.

Third-party libraries, datasets, radiographs, model checkpoints and other externally sourced materials remain subject to their own licenses and redistribution restrictions. The project's MIT License does not automatically authorize redistribution of those materials.

For the release checklist, see [PUBLICATION_SAFETY.md](PUBLICATION_SAFETY.md).
