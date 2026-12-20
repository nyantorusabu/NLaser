//! MENU.draw.sub: shared outgoing and incoming menu substate geometry.
use std::cell::Cell;

const PART_MS: f64 = 600.;
const CHOSEN_DELAY: f64 = 0.15;

fn sample(incoming: bool, elapsed_ms: f64, header: bool, chosen: bool) -> [f64; 5] {
    let t = if elapsed_ms.is_finite() { elapsed_ms.clamp(0., PART_MS) / 1000. } else { 0. };
    let k = if incoming { (0.6 - t).max(0.) } else { t };
    let rows = if incoming { 1000. } else { 2000. } * k * k;
    let delayed = (t - CHOSEN_DELAY).max(0.);
    let chosen_rows = if !incoming && chosen { 2000. * delayed * delayed } else { rows };
    let top = if header { -600. * k * k } else { 0. };
    [if incoming { 1. } else { 0. }, rows, chosen_rows, top, 400. * k * k]
}

thread_local! { static FRAME: Cell<[f64; 5]> = const { Cell::new([0.; 5]) }; }

/// Five slots [phase, row x, chosen x, top y, right x] in linear memory.
/// The caller uses the time of this substate, not the combined route duration:
/// original GAME.set T?/amU resets TIME.game.sub at each transition.
#[no_mangle]
pub extern "C" fn menu_route_frame(incoming: u32, elapsed_ms: f64, header: u32, chosen: u32) -> *const f64 {
    FRAME.with(|frame| {
        frame.set(sample(incoming == 1, elapsed_ms, header == 1, chosen == 1));
        frame.as_ptr().cast()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn compare(actual: [f64; 5], expected: [f64; 5]) {
        for (a, b) in actual.into_iter().zip(expected) {
            assert!((a - b).abs() < 1e-9, "{a} != {b}");
        }
    }

    #[test]
    fn source_first_middle_end_and_late_frame_geometry() {
        compare(sample(false, 0., false, true), [0., 0., 0., 0., 0.]);
        compare(sample(false, 5. * 1000. / 30., false, true),
            [0., 2000./36., 2000./3600., 0., 400./36.]);
        compare(sample(false, 300., false, true), [0., 180., 45., 0., 36.]);
        compare(sample(false, 300., true, false), [0., 180., 180., -54., 36.]);
        compare(sample(false, 950., true, false), [0., 720., 720., -216., 144.]);
        compare(sample(true, 0., true, false), [1., 360., 360., -216., 144.]);
        compare(sample(true, 300., true, false), [1., 90., 90., -54., 36.]);
        compare(sample(true, 300., false, false), [1., 90., 90., 0., 36.]);
        compare(sample(true, 650., true, false), [1., 0., 0., 0., 0.]);
    }
}
