<div align="center">

#  PeriodontalIQ

### AI-assisted periodontal bone-level assessment

**An explainable, dentist-in-the-loop desktop application for dental radiographs**

![Python](https://img.shields.io/badge/Python-Backend-3776AB?style=flat-square&logo=python&logoColor=white) ![PyTorch](https://img.shields.io/badge/PyTorch-Deep%20Learning-EE4C2C?style=flat-square&logo=pytorch&logoColor=white) ![React](https://img.shields.io/badge/React-TypeScript-149ECA?style=flat-square&logo=react&logoColor=white) ![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11-334155?style=flat-square) ![Status](https://img.shields.io/badge/Status-Research%20Prototype-8B5CF6?style=flat-square)

**Developed by Akshara Senthil · Class XII · 2026**

*Computer vision · Human-centered AI*

[Explore the workflow](#see-it-in-action) · [Model pipeline](#how-it-works) · [Research results](#research-evidence) · [Run locally](#running-periodontaliq)

</div>

---

## The Problem

I noticed that periodontal bone loss on dental X-rays was often assessed visually. I later learned that this assessment can depend on a dentist's judgement and experience, with interpretations potentially varying between dentists.

This made me wonder whether bone loss could be measured more consistently, particularly when comparing X-rays taken at different appointments. Quantitative measurements could help dentists monitor changes in periodontal bone levels over time and provide additional information when considering treatment options, including tooth preservation and dental implants.

**The problem I wanted to address was how to make periodontal bone-level assessment more quantitative, consistent and useful for monitoring dental health over time.**

## The idea

PeriodontalIQ is an AI-assisted application developed to assess periodontal bone levels from IOPA dental X-rays. It combines artificial intelligence, image processing, and mathematical measurements to identify dental structures and estimate radiographic bone loss.

**PeriodontalIQ explores a different approach: AI proposes; a human reviews; geometry measures.**

The application processes **intraoral periapical (IOPA) radiographs** using three deep-learning models to segment teeth and suggest the cementoenamel junction (CEJ), root apex, and alveolar bone crest. A reviewer can correct these suggestions before the software calculates side-specific radiographic bone-level percentages.

Rather than asking a neural network to predict a diagnosis directly, the project separates **anatomical localization** from **deterministic measurement**. This makes the calculation inspectable and the reviewer's corrections consequential.

> **Scope:** Research and educational prototype only. PeriodontalIQ has **not** been clinically validated and must not be used as a standalone diagnostic or treatment system.

## Live Application Demo

[▶ Watch / Download PeriodontalIQ Demo (MP4 – 50.4 MB)](Demo/Periodontal%20IQ%20Akshara%20Senthil.mp4)

- Three-screen application workflow
- AI-assisted tooth segmentation and anatomical landmark detection
- Human-in-the-loop landmark review and correction
- Geometric periodontal bone-loss calculation
- Patient ID search and saved case retrieval
- PDF report generation
- Local processing for patient data privacy

> PeriodontalIQ is a research and educational prototype. It has not been clinically validated for diagnostic use.

## See it in action

### 01 · Load an IOPA radiograph

Start a new case, select an anonymized PNG/JPEG image, check its orientation, and run the local AI pipeline.

![PeriodontalIQ dashboard showing new analysis and saved-case entry points](assets/screenshots/01-dashboard.png)

<details>
<summary><strong>See image selection and preparation</strong></summary>

![New case and radiograph upload](assets/screenshots/02-new-case.png)

![Radiograph preparation with orientation controls](assets/screenshots/03-image-preparation.png)

</details>

### 02 · Review and correct AI landmarks

The application overlays tooth regions and landmark proposals on the radiograph. The reviewer can **move, add, delete, or undo** landmark edits. Correct predictions can be left unchanged. A single **Approve & Continue** action records the reviewed case-wide landmark snapshot.

![Landmark review screen with tooth overlays and CEJ, apex, and bone crest points](assets/screenshots/04-landmark-review.png)

**Landmark legend:** 🟡 CEJ · 🟢 Root apex · 🔴 Alveolar bone crest

### 03 · Calculate and inspect bone-level results

The results screen calculates measurements **from the approved snapshot**, not from an unreviewed set of AI proposals. It displays the radiograph overlay alongside per-tooth, image-left and image-right results. Missing or ambiguous landmarks can leave a measurement **unavailable** instead of producing an invented number.

![Results screen showing geometric measurement lines and side-specific percentages](assets/screenshots/05-bone-level-results.png)

**Saved Cases and Patient History:** PeriodontalIQ allows dentists to save and reopen previous analyses through the **Review Saved Cases** section. Dentists can search using a patient ID to retrieve radiographs and assessment results recorded at different appointments. This enables them to review historical bone-level measurements and compare findings over time, supporting the monitoring of periodontal health. The application also supports case notes and **Print / Save PDF**.

## Documentation

- [**PeriodontalIQ User Guide**](User%20guide.pdf)
- [**PeriodontalIQ Technical Documentation**](Technical%20documentation.pdf)

## How it works
<div align="center">

<img src="assets/architecture.png" alt="PeriodontalIQ System Architecture" width="650">

</div>

*System architecture: AI landmark proposals → dentist review and approval → deterministic bone-level measurement.*

| Component | Method | Role |
|---|---|---|
| **Model 1** | Mask R-CNN, ResNet50-FPN V2 | Identify individual tooth instances and derive crops |
| **Model 2** | ResNet34 U-Net, GroupNorm decoder | Localize CEJ and root-apex landmarks |
| **Model 3** | ResNet34 U-Net, BatchNorm decoder | Localize image-left and image-right bone-crest landmarks |
| **Measurement engine** | Deterministic vector geometry | Calculate bone-level percentages from approved coordinates |
| **Review interface** | React + TypeScript | Inspect, edit, approve and report landmark-based results |

Model 2 uses **256 × 256 RGB tooth crops**; Model 3 uses **256 × 256 grayscale + tooth-mask input**. Heatmap peaks supply candidate landmark coordinates, which are mapped back to the radiograph coordinate system.

## Bone level Measurement

For each eligible tooth side, let **C** be the CEJ, **B** the bone crest and **A** the associated root apex. 

The measurement compares the CEJ-to-bone crest distance projected along the tooth's CEJ-to-apex axis with the total CEJ-to-apex distance.
Bone-Level Percentage = (Projected CEJ-to-Bone Crest Distance ÷ CEJ-to-Root Apex Distance) × 100

This formulation follows the **inclination of the tooth**, rather than assuming a fixed vertical direction. It is calculated separately for the image-left and image-right sides. For a single-rooted tooth, both sides may use the same apex; multi-rooted teeth require an appropriate side-to-root association.

A crest projected *before* the CEJ can yield a **negative signed percentage**. That is a geometric result, **not** a diagnosis of “negative disease.” Missing, invalid or ambiguous inputs prevent the affected measurement from being reported.

## Research evidence

The project used the **DenPAR** IOPA radiograph dataset. Historical project records describe **1,000 radiographs** divided into 650 training, 150 validation and 200 testing images; the published portfolio does not independently establish the original split membership or patient separation.


### Model Performance

| Model | Recorded Result | Evaluation |
|---|---|---|
| **Model 1 — Tooth Segmentation** | **95.75% F1** | Validation at IoU ≥ 0.50 and confidence 0.90 |
| **Model 2 — CEJ & Root Apex Detection** | **69.10% Macro F1** | Optimized sigma-5 candidate; research-stage evaluation |
| **Model 3 — Bone Crest Detection** | **86.45% PCK@10** | Validation; checkpoint-recorded localization within 10 pixels |
| **Model 3 — Independent Test** | **85.07% PCK@10** | Separate test-set landmark localization within 10 pixels |

Model 3's **86.45% validation PCK@10** and **85.07% independent test PCK@10** are separate evaluation results. PCK@10 measures the proportion of landmark predictions within 10 pixels of the reference coordinates; it is not a measure of clinical diagnostic accuracy.

*These results come from different models, checkpoints and evaluation protocols. They are not directly comparable and do not represent overall application accuracy or clinical diagnostic performance.*

## Privacy, Ethics & Responsible AI

PeriodontalIQ was developed with a strong emphasis on **patient privacy, data security, and ethical AI practices**. The AI models were trained using **DenPAR, a publicly available dental radiograph dataset**, rather than private patient records. As a **locally operated desktop application**, PeriodontalIQ is designed to process radiographs on the user's computer without requiring images to be uploaded to cloud-based AI services, helping reduce the risk of exposing sensitive medical data. Its **human-in-the-loop approach** promotes transparency, explainability, and professional oversight by allowing dentists to review and correct AI-generated landmarks before measurements are finalized. The application is intended for **research and educational purposes**, with AI serving as an assistive tool rather than a replacement for clinical judgment.

## Professional feedback

### Dental Professional Review

PeriodontalIQ was qualitatively reviewed by a dental professional using **20 anonymized intraoral periapical (IOPA) radiographs**. The dentist reported encouraging performance in tooth identification, CEJ and bone crest detection, and bone-level measurement, while identifying root apex detection as an area for improvement.

As part of the review process, I actively collaborated with dental professionals and students at Sree Balaji Dental College, demonstrated the application's workflow, discussed its measurement outputs and sought feedback to identify areas for further improvement.

The review particularly highlighted the value of the **human-in-the-loop approach**, where dentists can correct AI-generated landmarks before measurements are calculated. The dentist also recognised PeriodontalIQ's potential, with further refinement, as a **teaching and support tool for dental students** learning to assess periodontal bone loss.

This feedback was a qualitative review of the prototype, not a controlled clinical validation study. It does not establish diagnostic accuracy, clinical agreement or suitability for treatment decisions.

[**View Dentist Feedback Letter**](Dentist%20feedback.pdf)

## Engineering decisions

- **Human-in-the-loop by design.** Landmark proposals remain editable; one case-wide approval establishes the coordinates used for downstream measurements.
- **Auditable geometry.** Landmark positions, measurement lines and side-specific percentages can be inspected rather than hidden behind a severity prediction.
- **No fabricated results.** Incomplete or ambiguous landmark associations can produce an unavailable result for the affected side.
- **Local-first processing.** Inference and measurement processing run on the Windows computer; case data and reports are stored locally. Local storage reduces reliance on external services but does not itself guarantee security.
- **Testable components.** The technical documentation records **17 passing focused regression tests** covering selected geometry, transforms, associations and approval safeguards.

## Technology stack

| Layer | Tools |
|---|---|
| AI and image processing | Python, PyTorch, torchvision |
| Desktop backend | FastAPI, bundled local Python runtime |
| Interface | React, TypeScript, Vite |
| Local data | SQLite, local case/draft/report files |
| Distribution | Windows x64 desktop installer |

## Running PeriodontalIQ

### Model distribution policy

**Standalone trained model checkpoints are excluded from the GitHub source files and pip packages.** Pip users must obtain authorized copies separately. The Windows installer may contain all three model weights together with the application; this bundled distribution is distinct from publishing standalone checkpoint files.

### Windows installer installation

The documented desktop installer targets **Windows 10/11 x64** and bundles the frontend, backend, Python runtime and all three model checkpoints. **Windows installer users do not need to install Python or Node.js, or configure checkpoints separately.**

1. Ensure the **Microsoft Visual C++ v14 x64 Redistributable** prerequisite is available.
2. Launch `PeriodontalIQ-Setup-1.0.0-x64.exe` **if you have obtained it from an authorized source**.
3. Open PeriodontalIQ from the desktop shortcut or Start menu, select **New Case**, and load an **authorized, anonymized IOPA PNG/JPEG**.
4. Review the AI landmarks, approve the case, calculate bone-level results, and save/export the report.

The installer is **unsigned** and may trigger Windows security or organizational policy warnings. **Do not bypass Defender, SmartScreen or institutional controls.** The recorded desktop tests were performed on a Windows 11 computer; installation on an independent clean machine remains to be established. No GitHub Release or public installer distribution is claimed by these instructions.

## Install the Python backend with pip

Use a user-owned virtual environment on Windows with Python 3.12 or newer. Python 3.12 is the verified version for this packaging. The Microsoft Visual C++ x64 runtime is required by native dependencies.

From a local source checkout, run in PowerShell:

```powershell
# Open PowerShell in the repository root.
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install .
.\.venv\Scripts\python.exe -m pip check
```

For direct installation from GitHub, Git must also be installed. Replace the example URL with the verified repository URL. The selected remote revision must include `pyproject.toml`; the template below is not a verified download URL. Do not put access tokens in the command or URL.

```powershell
$RepositoryUrl = "https://github.com/OWNER/REPOSITORY.git"
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install "git+$RepositoryUrl"
```

Pip installs the Python backend, its nine declared dependencies from `backend/requirements.txt`, and the `periodontaliq-api` launcher. Dependency versions remain unpinned; the package does not establish a checkpoint-compatible training environment. Pip does **not** install Node.js, frontend npm dependencies, the Electron desktop installer, model checkpoints, research images, or saved cases. Installing this Python package alone does not install the three-screen desktop application. No cloud inference or credential configuration is introduced.

### Pip users: supply the model files separately

**This step applies to pip users, not Windows installer users.** Checkpoints are not present in the published source folder or pip package. The installed backend expects its own `models/` directory beside the installed backend files. Display the exact destination with:

```powershell
$paths = .\.venv\Scripts\python.exe -m periodontaliq --show-paths | ConvertFrom-Json
$paths
```

Obtain authorized copies of `model1_maskrcnn.pth`, `model2_cej_apex.pt`, and `model3_bone_level.pt`. Enter the folder containing them, then copy them to the installed destination; the commands leave the originals in place:

```powershell
$ModelSource = Read-Host "Folder containing your authorized checkpoint files"
New-Item -ItemType Directory -Force -Path $paths.models | Out-Null
Copy-Item -LiteralPath (Join-Path $ModelSource 'model1_maskrcnn.pth') -Destination $paths.model1
Copy-Item -LiteralPath (Join-Path $ModelSource 'model2_cej_apex.pt') -Destination $paths.model2
Copy-Item -LiteralPath (Join-Path $ModelSource 'model3_bone_level.pt') -Destination $paths.model3
.\.venv\Scripts\python.exe -m periodontaliq --check-models
```

The check confirms file existence only; it never loads checkpoints or verifies model accuracy. Model files are excluded from the Python distribution. Installation does not download or alter them. Full inference requires the original compatible checkpoints, not placeholder files.

The installed backend writes its local registry, uploads, and case/review/report files beneath the installed backend directory. `--show-paths` identifies the registry and case locations. Use a writable, user-owned environment and back up those records before replacing or removing that environment. Existing source-checkout records are not automatically copied or migrated.

### Launch the existing local API and frontend

Start the installed API in the first PowerShell terminal:

```powershell
# From the repository root, after pip installation and model setup:
.\.venv\Scripts\python.exe -m periodontaliq
# Equivalent launcher: .\.venv\Scripts\periodontaliq-api.exe
```

The API binds to `127.0.0.1:8001`; existing endpoints and inference remain unchanged. The original source launch also remains available from `backend/` using the environment's Python and `-m uvicorn windows_api:app --host 127.0.0.1 --port 8001`. Run one backend at a time; source and installed backends have separate storage and model locations.

The frontend requires a separate source checkout, Node.js and npm (checks used Node.js 24). From the same source folder, start a second PowerShell terminal:

```powershell
# Open a second PowerShell terminal in the repository root.
Set-Location frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:8082/new-case`. The existing Vite `/api` proxy targets `http://127.0.0.1:8001`. The frontend's three-screen workflow, review controls and calculation code are preserved. The included DenPAR demonstration data are precomputed research examples, separate from inference on a user's uploaded image. Dataset attribution and redistribution considerations are described in [the third-party notices](THIRD_PARTY_NOTICES.md).

Production frontend validation is separate from pip:

```powershell
# From the repository root:
npm --prefix frontend run lint
npm --prefix frontend run build
```

`npm run build` produces static frontend files only. A production deployment still needs a host with an equivalent local `/api` proxy; pip does not configure that host or package Electron.

### Verification commands

From the repository root:

```powershell
.\.venv\Scripts\python.exe -B -m unittest discover -s tests -v
.\.venv\Scripts\python.exe -B tools/check_source.py
```

The tests use artificial geometry and do not establish clinical accuracy or checkpoint compatibility. The original PeriodontalIQ source code is licensed under the MIT License; third-party materials remain subject to their respective licenses and redistribution restrictions.

## Limitations and next steps

PeriodontalIQ is a prototype, and its limitations are central to the engineering problem: overlapping teeth, low-contrast CEJs, obscured or multiple root apexes, irregular bone crests, and image-quality variation can affect localization. Small coordinate errors can propagate into percentage measurements. The available results do **not** establish clinical agreement, diagnostic performance, or fully independent end-to-end validation.

Future work includes expanding and diversifying the evaluation dataset, improving multi-root apex association, comparing AI-proposed versus reviewer-corrected measurements, strengthening reproducibility of training and evaluation, and studying the tool's potential for **dental education** under professional supervision.

## Responsible use and attribution

- Use anonymized or appropriately authorized radiographs. Avoid publishing patient-identifying images or case records.
- AI outputs are proposals requiring qualified review. The software does not independently issue a diagnosis or treatment recommendation.
- DenPAR is an external research dataset. PyTorch, torchvision, FastAPI, React, TypeScript and Vite are third-party technologies; their respective licenses and attribution requirements apply.
- **Standalone trained model checkpoints, private radiographs and runtime case records are excluded from GitHub source files and pip packages.** The Windows installer may bundle all three model weights. DenPAR demo assets require dataset attribution and redistribution-rights review; see the third-party notices.

## Sample Analysis Reports

These reports demonstrate PeriodontalIQ's AI-assisted landmark review and geometric bone-level measurements. They are research and educational examples, not clinically validated diagnostic reports.

- [Sample case report 1.pdf](Reports/Sample%20case%20report%201.pdf)
- [Sample case report 2.pdf](Reports/Sample%20case%20report%202.pdf)
- [sample case report 3.pdf](Reports/sample%20case%20report%203.pdf)
- [Sample case report 4.pdf](Reports/Sample%20case%20report%204.pdf)
- [Sample case report 5.pdf](Reports/Sample%20case%20report%205.pdf)

## DenPAR Dataset Attribution

PeriodontalIQ was developed using the **DenPAR (Annotated Intra-Oral Periapical Radiographs Dataset for Machine Learning)** dataset.

The sample PDF reports contain radiographs sourced from DenPAR, with AI-generated landmark overlays and geometric bone-level measurements added through PeriodontalIQ.

**Official citation:**

Rasnayaka, S., Leuke Bandara, D., Jayasundara, A. et al. (2025). DenPAR: Annotated Intra-Oral Periapical Radiographs Dataset for Machine Learning. *Scientific Data, 12*, 1615. [https://doi.org/10.1038/s41597-025-05906-9](https://doi.org/10.1038/s41597-025-05906-9)

**Dataset source:** [https://zenodo.org/records/16645076](https://zenodo.org/records/16645076)

**Dataset license:** [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)

The original radiographs are credited to the DenPAR dataset creators. PeriodontalIQ adds AI-generated anatomical landmark annotations, overlays and measurement visualizations.

The MIT License applies to the original PeriodontalIQ source code. DenPAR radiographs remain licensed under CC BY 4.0.

## AI Assistance Acknowledgment

ChatGPT (OpenAI) was used as a learning and technical support tool during the development of PeriodontalIQ, particularly for understanding AI and machine learning concepts. 

## License

The original PeriodontalIQ source code is licensed under the MIT License. See [LICENSE](LICENSE) for details.

Third-party libraries, datasets, radiographs, and other externally sourced materials remain subject to their respective licenses and redistribution restrictions.

<div align="center">

**PeriodontalIQ** · Built at the intersection of biomedical science, computer vision and human-centered software design.

*Akshara Senthil · 2026*

</div>
