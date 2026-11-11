# Publication checklist

## License and third-party materials

The original PeriodontalIQ source code is licensed under the [MIT License](LICENSE),
copyright © 2026 Akshara Senthil. Third-party libraries, datasets, radiographs,
images and other externally sourced materials retain their respective licenses
and redistribution restrictions. The MIT License does not automatically authorize
redistribution of DenPAR materials, trained checkpoints or other restricted assets.

## Model and installer distribution policy

- **Public GitHub source repository:** do not commit standalone trained checkpoints
  such as `.pth`, `.pt`, `.ckpt` or `.safetensors`, or use Git LFS to add them.
  Do not commit installer binaries into the source repository.
- **Pip packages:** wheels and source distributions must contain no model
  checkpoints.
- **Windows installer:** it may bundle all three original trained checkpoints,
  subject to verification of model, dataset and other applicable redistribution
  rights. The installer is intended for separate distribution as a **GitHub
  Release asset**, not as a committed source-repository binary.
- **The installer contains model weights. Their redistribution permissions must
  be confirmed before any public release.**
- Windows installer users should receive the complete runtime and model bundle;
  they should not need to configure model paths or manually copy checkpoints.
- Pip/source users must supply authorized, compatible checkpoints separately,
  following the README. Preserve all original local model files unchanged.

This document records intended policy only. It does not claim that an installer
has been published, independently tested or legally cleared for redistribution.

## Privacy, security and research safeguards

Do not expose personal absolute model paths, private Google Drive paths,
credentials, API keys, patient information or private radiographs in source,
documentation, packages or installer contents. Keep local records, snapshots,
logs, environments, caches, build outputs and unreviewed research documents out
of public uploads. Do not upload the entire working folder.

PeriodontalIQ remains a research and educational prototype, not a clinically
validated diagnostic or treatment system. Use authorized, anonymized research
images and retain qualified human review of AI proposals and measurements.

## Before publication

- Confirm redistribution permissions for the bundled checkpoints and their
  underlying models, datasets and incorporated materials. Include applicable
  third-party notices and license texts in any installer distribution.
- Review DenPAR demo images, precomputed results, screenshots and logos for
  attribution, redistribution rights and privacy. A source-file manifest or the
  project's MIT License is not a grant of permission for these materials.
- Run the 17 regression tests, frontend lint/build and package-content checks.
  Review lifecycle dependency warnings without changing request or draft behavior
  merely to satisfy a linter.
- Build fresh wheels and source archives; inspect every member for checkpoints,
  private records, credentials and unnecessary binaries. Review installer contents
  separately because the installer is permitted to contain authorized weights.
- Compare local model hashes before and after preparation; never delete originals.
- Prepare and review an up-to-date source upload manifest and its hashes, including
  `LICENSE`. Review any installer separately as a prospective Release asset.
  Inclusion in either candidate does not establish publication or rights clearance.
- Check the actual remote's tracked files and history before release. Ignore rules
  do not remove already tracked weights, secrets or earlier commits.
