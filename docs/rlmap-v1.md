# RustLaser .rlmap v1

`.rlmap` v1 is RustLaser's data-only exchange format, not an upstream Re:LASER or NYADDON format. It is a UTF-8 JSON file up to 16 MiB.

- `kind` must be `"rustlaser-map"` and `version` must be `1`.
- `title` optionally names the imported pack. By default RustLaser uses the filename without `.rlmap`.
- `project` contains Scratch-style chart lists. The native parser reads the stage's `譜面データ/charts` list, or the documented legacy `main` sprite's `songsdata` list. It must contain at least one playable chart.
- This file does not bundle or load music, artwork, Mods or executable content. Use an SB3 when you need supported physical assets inside the archive.

A self-authored minimal example is in `tools/fixtures/rustlaser-example.rlmap`.
