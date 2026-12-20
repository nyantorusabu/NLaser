# Chart event inventory

Pinned project 388537072, October 2026 reference: 29 built-in charts.
The original-chart-events test verifies the raw stream and imported record
counts. This checks retention, not identical rendering of every event.

| Row | In reference | Runtime consumer |
|---|---:|---|
| bpm | 76 | Rust chart beat/audio clock |
| spd | 1665 | Rust scroll clock |
| cam | 1611 | Rust camera event evaluator and Canvas projection |
| col | 1811 | Canvas palette transitions |
| line | 2403 | Authored guide geometry and lane drawing |
| mod | 3 | Retained on the chart; not generally executed |

Original main/x} selects the mod row, b; appends to PLAYER.event.MOD,
and af~ broadcasts on the player route. These references are not timed
note rows. Recording the reference does not implement a runtime for the
associated Scratch blocks/sprites/extensions. The built-in references are
how2play, how2mod, and binarybullethell_hard.

The Studio chart 1219512272 also authors `spd/103/999999999999`.
Large finite rates are kept in the scroll clock, not clipped at import.
Re-013's extension recognizes Mod tags case-insensitively.
