Build resources for packaging live here.

- `icon.png`: 512 px master of the fork's icon (fork symbol over a Roman two, supplied by the repository owner)
- `icon.ico`: Windows icon used by Electron Builder and the tray, 16 to 256 px, made from the same image (48 px and below use a tighter crop)
- `icon.svg`: icon of the upstream project, kept for reference

`scripts/generate_icon.py` draws the upstream icon and overwrites `icon.ico`; do not run it for this fork.
