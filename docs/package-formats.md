# RustLaser Package import formats

RustLaser had no prior documented `.rmpack` format. Version 1 is a flat ZIP with a UTF-8 `package.json`:

```json
{"kind":"rustlaser-package","version":1,"title":"Summer","maps":["first.rlmap","second.rlmap"]}
```

Each listed file has exactly one Map (a chart/difficulty). The order is preserved. Its audio, font PNGs and original Mod source bytes live in that Map, and cannot be resolved through another Map even if the filenames are identical. Both native and data-only `.rlmap` files are valid. A standalone `.rlmap` uploaded directly keeps standalone provenance; a `.rmpack` is a Package even with one Map.

A legacy flat `.zip` instead contains `chart.txt` in Re:LASER slash-delimited row format, and exactly one associated audio file per authored song header. Sibling difficulties under one song header reuse that recording. The audio stem must match the authored or display title exactly after Unicode NFC normalization, case-sensitive; the extension is case-insensitive. Missing, unused or ambiguous recordings reject the entire import. Directory entries, paths, links, duplicate names, oversized data and corrupt ZIP CRCs are rejected. Supported file types are WAV, MP3, Ogg/Opus, FLAC, M4A/AAC, WebM and AIFF, subject to the importing browser actually decoding that codec. `chart.txt` accepts UTF-8, BOM-marked UTF-16 or Shift_JIS; unflagged Japanese ZIP names are tried as UTF-8 and then Shift_JIS. No remote assets are requested.

Both containers have a 64 MiB cap on the file and expanded member sizes; up to 128 Maps. Independent legacy records are not reclassified based on their song or difficulty counts. Package import does not export a new public file, execute embedded Mod sources, or upload any user file.
