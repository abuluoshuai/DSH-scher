# dsh-pet attribution / 署名

This directory vendors **dsh-pet** by **PC2005-cloud**.

- Original project: <https://github.com/PC2005-cloud/dsh-pet>
- Original plugin source: <https://github.com/PC2005-cloud/dsh-pet/tree/main/dsh-pet>
- Original author: PC2005-cloud
- Upstream version: `0.4.13`

## License

- Source code: **MIT** (see `LICENSE` in this directory).
- Animations / images / source-video assets: distributed by the upstream project
  for open-source use, **non-commercial**; see the upstream license section.
- Character assets: **CC BY-NC-SA 4.0** (Attribution · NonCommercial · ShareAlike).

The pet character is **not** an official DeepSeek mascot. Upstream credits:

- Prototype “溟月” (Mingyue): Bilibili [@上善无形](https://space.bilibili.com/4456176)
- DeepSeek version (maid whale girl) design: Bilibili [@ZipZipPipe](https://space.bilibili.com/4168597)

## Derivative-work requirement

Upstream requires derivative / reskinned / integration work published on public
channels (GitHub repositories, product sites, etc.) to include the original
author's project URL:

<https://github.com/PC2005-cloud/dsh-pet>

This repository does so in its root `README.md`, `modules.json`, the bundle
patch comment and this file. Keep the link (and the non-commercial asset terms)
when redistributing DSH-Scher.

## DSH-Scher integration

This vendored copy is mounted as a normal plugin row by DSH-Scher's root
`cordis.patch.yml`. Its upstream `dsh.bundle.patch` metadata and
`cordis.patch.yml` are intentionally removed so Plugin Manager does not list it
as a second, standalone bundle; enable/disable it from the Scher module list.
