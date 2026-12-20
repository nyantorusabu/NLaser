# Local play records

NYADDON's public game extension constructs a record ID from the song and difficulty (`GChartID`), storing the score in `re_score`. Its `NYADDON` sprite compares the result against the prior score before calling the update (`h]` → `de`), skips disabled/auto-play scoring (`gh`), and paints either score+rank or `nodata` on difficulty rows (`he`, `cKt`, `bd`, `Fv`). No play-count field is present in the referenced extension; the count is a RustLaser addition.

A naturally finished run counts once, even if it scores zero. Leaving a run before the results screen does not count. A lower replay never replaces a higher score. The difficulty row is the only place where records are displayed.

Records are stored in this browser profile. Pack, authored song and difficulty identity, and a revision fingerprint computed from judgement inputs prevent reuse across unrelated packs or changed charts. The downloadable pack catalogue can carry the record revision before the player opens a chart. No account, remote record, or network fetch is used for scoring; private browsing or clearing site data can remove local records. Independently importing the same file twice creates two pack entries and keeps their records separate.

Records keep the original three-element shape `[best, rank, plays]` for older data and for plays without Just%. A completed play adds a fourth element storing the best rounded Just% independently of the score (`[best, rank, plays, bestJust]`); it is shown in the difficulty row only while the 表示 setting is on, and enabling the setting later reveals stored values. An abandoned play, including exit or retry from the pause menu, never counts as a play or changes these values. See `docs/p0-play-timing-pause-just.md` for the Just% definition.
