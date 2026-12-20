//! PLAYER.drawUI.result and the MENU.draw.sub return from it.
//! Pinned Re:LASER 2.17: a;C/cgx, TR, bjM, Ic..Iq.
use std::cell::Cell;

#[derive(Debug, PartialEq)]
struct ResultFrame {
    character_y: f64,
    character_angle: f64,
    wing_end_y: f64,
    ribbon: [[f64; 2]; 4],
    score_diameter: f64,
}
impl ResultFrame {
    fn sample(chart_ms: f64, reduced: bool) -> Self {
        // T~/hD: Scratch rounds the authored chart clock before drawing.
        let ms = if chart_ms.is_finite() && !reduced { (chart_ms + 0.5).floor() } else { 0. };
        let beat = (ms * 0.1).to_radians().sin();
        let half = (ms * 0.05).to_radians().sin();
        Self {
            // Canvas negates Scratch's upward Y; x=0 becomes x=240.
            character_y: 235. - 4. * beat, // LD
            character_angle: -90. + 2. * half,
            wing_end_y: 260. - 8. * beat, // ^s/^t
            ribbon: [ // mD/bu/aB
                [360. + 4. * half, 180. - 4. * beat],
                [390. + 3. * half, 200. - 3. * beat],
                [380. + 2. * half, 220. - 2. * beat],
                [400. + half, 270. - beat],
            ],
            // ^C/chq: the normal (not upload-focused) score circle.
            score_diameter: 202. + 4. * (ms * 0.2).to_radians().sin(),
        }
    }

    fn slots(&self) -> [f64; 12] {
        let [[a, b], [c, d], [e, f], [g, h]] = self.ribbon;
        [self.character_y, self.character_angle, self.wing_end_y,
            a, b, c, d, e, f, g, h, self.score_diameter]
    }
}

fn return_slots(elapsed_ms: f64, reduced: bool) -> [f64; 5] {
    let elapsed_ms = if elapsed_ms.is_finite() { elapsed_ms.max(0.) } else { 0. };
    if reduced || elapsed_ms > 600. { return [0.; 5]; } // b:!: strictly greater.
    let remaining = (600. - elapsed_ms) / 1000.;
    let ramp = remaining * remaining;
    // Ic: disabled until the handoff. :} rows / :` top / aYd left / :@ right.
    [1., 1000. * ramp, -600. * ramp, -400. * ramp, 400. * ramp]
}

thread_local! {
    static RESULT: Cell<[f64; 12]> = const { Cell::new([0.; 12]) };
    static RETURN: Cell<[f64; 5]> = const { Cell::new([0.; 5]) };
}

#[no_mangle]
pub extern "C" fn result_draw_frame(chart_ms: f64, reduced: bool) -> *const f64 {
    RESULT.with(|f| { f.set(ResultFrame::sample(chart_ms, reduced).slots()); f.as_ptr().cast() })
}

#[no_mangle]
pub extern "C" fn result_return_frame(elapsed_ms: f64, reduced: bool) -> *const f64 {
    RETURN.with(|f| { f.set(return_slots(elapsed_ms, reduced)); f.as_ptr().cast() })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn near(a: f64, b: f64) { assert!((a - b).abs() < 1e-9, "{a} != {b}"); }

    #[test]
    fn original_result_uses_the_live_rounded_chart_clock_not_an_entry_timer() {
        let base = ResultFrame::sample(0., false);
        let actual = ResultFrame::sample(124998., false); // original observed result f0
        near(actual.character_y, 235. - 4. * 12499.8_f64.to_radians().sin());
        assert_ne!(actual, base);
        assert_eq!(ResultFrame::sample(124998.49, false), actual);
        assert_ne!(ResultFrame::sample(124998.5, false), actual);
        assert_eq!(ResultFrame::sample(124998., true), base);
        let at = ResultFrame::sample(450., false);
        near(at.score_diameter, 206.);
        near(at.character_y, 235. - 4. * 0.5_f64.sqrt());
        near(at.ribbon[0][0], 360. + 4. * 22.5_f64.to_radians().sin());
        near(at.wing_end_y, 260. - 8. * 0.5_f64.sqrt());
    }

    #[test]
    fn direct_back_return_locks_through_nominal_frame_eighteen() {
        for (frame, expected) in [
            (0., [1.,360.,-216.,-144.,144.]),
            (9., [1.,90.,-54.,-36.,36.]),
            (18.,[1.,0.,0.,0.,0.]),
            (19., [0.;5]),
        ] {
            for (a,b) in return_slots(frame*1000./30.,false).into_iter().zip(expected) { near(a,b); }
        }
        assert_eq!(return_slots(0., true), [0.;5]);
    }
}
