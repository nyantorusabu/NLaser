# Studio glyph provenance

[Re-013's importer](https://github.com/nyantorusabu/Re-013/blob/main/Re_Laser_Ext.js#L1378-L1459) selects the stage chart list or legacy `main.songsdata`, and prefers `MUSIC.sounds` to `main.sounds`. The `Editor-TIM` marker doubles numeric-note heights, not glyph sizes. Both layouts read font costumes from `main.costumes`, using their `md5ext` and recorded rotation center. The importer [fits one-character costumes to a 7×7 bitmap](https://github.com/nyantorusabu/Re-013/blob/main/Re_Laser_Ext.js#L1706-L1745).

Verified public project data:
- [MARENOL / 538297041](https://scratch.mit.edu/projects/538297041): `Editor-TIM`, `main.songsdata`, `main.sounds`, 226 one-character PNGs, 2 parsed charts and 1 mapped recording. Four characters (希望涙添) do not have an original atlas image.
- [Re:LASER / 388537072](https://scratch.mit.edu/projects/388537072): stage chart list, `MUSIC.sounds`, 298 one-character PNGs, 29 parsed charts and 19 mapped recordings. All these character names already have original atlas images in this build.

The browser retrieves qualifying public Scratch PNGs only when explicitly importing. One import holds at most 256 distinct files, each at most 32 KiB and 64×64, verifies image decoding, and saves typed bytes alongside the chart and audio in one transaction. The selected pack can use those bytes after a reload without making any font request. Local SB3s use bytes in their uploaded ZIP; an older imported Studio pack with no stored font data uses local font fallback until reimported. The shared Re:LASER atlas takes precedence; unsupported SVG/other costumes are not imported as font images. No work or downloaded source asset is redistributed by this feature.
