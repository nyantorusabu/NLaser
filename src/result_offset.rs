//! Re:LASER PLAYER.recommendOffset.calc.add (a]!, followed by a])).
#[derive(Default)]
pub(crate) struct OffsetAverage {
    average: f64,
    samples: u32,
}

// Scratch operator_round delegates to Math.round: ties go toward +infinity.
fn scratch_round(value: f64) -> f64 {
    let floor = value.floor();
    if value - floor >= 0.5 { floor + 1. } else { floor }
}

impl OffsetAverage {
    pub(crate) fn observe_manual_hit(&mut self, authored_note_ms: f64, chart_ms: f64) {
        if !authored_note_ms.is_finite() || !chart_ms.is_finite() { return; }
        // aiI: notes.ms - CHART.ms; T~/hD has already rounded the live clock.
        let ms = authored_note_ms - scratch_round(chart_ms);
        let n = f64::from(self.samples);
        self.average = (self.average * n + ms) / (n + 1.);
        self.samples += 1;
    }

    // NaN is the WASM boundary's no-sample sentinel; a measured zero is valid.
    pub(crate) fn delta(&self) -> f64 {
        if self.samples == 0 { return f64::NAN; }
        let rounded = scratch_round(self.average);
        if rounded == 0. { 0. } else { -rounded }
    }

    #[cfg(test)]
    pub(crate) fn len(&self) -> u32 { self.samples }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scratch_rounds_chart_clock_then_average_including_negative_ties() {
        let delta = |note, chart| {
            let mut data = OffsetAverage::default();
            data.observe_manual_hit(note, chart);
            data.delta()
        };
        assert_eq!(delta(100., 100.49), 0.);
        assert_eq!(delta(100., 100.5), 1.);
        assert_eq!(delta(100., 99.49), -1.);
        assert_eq!(delta(100., 99.5), 0.);
        assert_eq!(delta(99.5, 100.), 0.); // original -round(-0.5), not round(+0.5)
        assert_eq!(delta(100.5, 100.), -1.);
        assert_eq!(delta(98.5, 100.), 1.);
        assert_eq!(delta(101.5, 100.), -2.);
    }
}
