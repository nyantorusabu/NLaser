//! Source-derived TITLE.draw.sub frame generator; no browser or audio state.
use std::{cell::Cell, f64::consts::PI};

const CREATOR_END_MS: f64 = 1_400.;
const TRAILS_END_MS: f64 = 2_100.;
const SINGLE_END_MS: f64 = 2_200.;
const WORDMARK_START_MS: f64 = 2_400.;
const EXIT_MS: f64 = 800.;
const TITLE_OFFSET_SECONDS: f64 = 0.12; // %TITLE.offset

#[derive(Clone, Copy, Debug, PartialEq)]
enum TitleFrame {
    Creator(f64),
    Trails([f64; 3]),
    Single,
    Blank,
    Wordmark { logo_y: f64, icon_size: f64, angle: f64, zoom: f64, press: f64 },
    Leaving { x: f64, y: f64, size: f64, angle: f64 },
    Departed,
}

impl TitleFrame {
    fn entry(ms: f64) -> Self {
        let s = ms / 1000.;
        if ms < CREATOR_END_MS {
            let alpha = if ms < 1_000. {
                ((s - 0.2) / 0.2).clamp(0., 1.)
            } else {
                1. - ((s - 1.) / 0.2).clamp(0., 1.)
            };
            return Self::Creator(alpha);
        }
        if ms < TRAILS_END_MS {
            let t = (ms - CREATOR_END_MS) / 1000.;
            return Self::Trails([0.5, 0.6, 0.7].map(|delay| {
                // Read the actual branches of TITLE.draw.sub's oM:
                // aVB takes the quadratic while t < delay; b-b holds at -150 after.
                -150. + 2000. * (t - delay).min(0.).powi(2)
            }));
        }
        if ms < SINGLE_END_MS { return Self::Single; }
        if ms < WORDMARK_START_MS { return Self::Blank; }
        let t = (ms - WORDMARK_START_MS) / 1000.;
        let beat = (t + TITLE_OFFSET_SECONDS) * 2.5;
        let pulse = (beat * PI).sin().abs();
        let angle = if t < 1. { 2000. * (t - 1.).powi(2) } else { 0. };
        let zoom = if t < 0.2 { 750. + 16000. * (t - 0.2).powi(2) } else { 750. };
        let press = 0.4 + 0.6 * (1. - (beat * PI / 4.).sin().abs());
        let logo_y = if t < 0.2 { -10. } else { -10. - pulse * 2. };
        let icon_size = 55. - pulse * 5.;
        Self::Wordmark { logo_y, icon_size, angle, zoom, press }
    }

    fn exit(ms: f64) -> Self {
        if ms > EXIT_MS { return Self::Departed; }
        let sq = (ms / 1000.).powi(2);
        // Y is negated for the Canvas receiver's downward coordinate system.
        Self::Leaving { x: -150. + 200. * sq, y: -50. + 100. * sq,
            size: 50. + 2000. * sq, angle: 500. * sq }
    }

    // Fixed WASM output buffer: each enum owns the payload slots after its tag.
    fn slots(self) -> [f64; 6] {
        match self {
            Self::Creator(alpha) => [0., alpha, 0., 0., 0., 0.],
            Self::Trails([a,b,c]) => [1., a, b, c, 0., 0.],
            Self::Single => [2., 0., 0., 0., 0., 0.],
            Self::Blank => [3., 0., 0., 0., 0., 0.],
            Self::Wordmark {logo_y,icon_size,angle,zoom,press} => [4.,logo_y,icon_size,angle,zoom,press],
            Self::Leaving {x,y,size,angle} => [5.,x,y,size,angle,0.],
            Self::Departed => [6.,0.,0.,0.,0.,0.],
        }
    }
}

thread_local! { static FRAME: Cell<[f64; 6]> = const { Cell::new([0.; 6]) }; }

/// Return the frame's six f64 slots in WASM linear memory. Valid until the next
/// call. JS reads immediately and retains no memory views between frames.
#[no_mangle]
pub extern "C" fn title_frame(ms: f64, exiting: u32) -> *const f64 {
    let ms = if ms.is_finite() { ms.max(0.) } else { 0. };
    let value = if exiting == 0 { TitleFrame::entry(ms) } else { TitleFrame::exit(ms) };
    FRAME.with(|frame| {
        frame.set(value.slots());
        frame.as_ptr().cast()
    })
}

#[no_mangle]
pub extern "C" fn title_exit_duration_ms() -> f64 { EXIT_MS }

/// TITLE.draw.sub / rogo3 (:f): abs(t - 0.8 seconds) squared.
#[no_mangle]
pub extern "C" fn title_exit_music_scale(elapsed_ms: f64) -> f64 {
    if !elapsed_ms.is_finite() { return 0.; }
    (0.8 - elapsed_ms.max(0.)/1000.).max(0.).powi(2)
}

// MENU.draw.sub / senkyoku_init_fromtitle (H;, :m, :l, :B, H[).
// [active, row x, left rail x, right rail x, blue-ring radius, pen diameter].
fn menu_landing_slots(ms: f64) -> [f64; 6] {
    if !ms.is_finite() || ms > 600. { return [0.; 6]; }
    let t = ms.max(0.) / 1000.;
    let ease = (0.6 - t).max(0.).powi(2);
    let (radius, width) = if t < 0.4 {
        let r1 = 4000. * t.powi(2);
        (150. + r1 * 0.25, ((600. - r1) * 0.5).max(1.))
    } else { (0., 0.) };
    [1., 1000. * ease, -400. * ease, 400. * ease, radius, width]
}

#[no_mangle]
pub extern "C" fn pack_title_landing_frame(elapsed_ms: f64) -> *const f64 {
    FRAME.with(|frame| {
        frame.set(menu_landing_slots(elapsed_ms));
        frame.as_ptr().cast()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exit_music_follows_original_unnormalized_quadratic() {
        for (ms, expected) in [(0., 0.64), (200., 0.36), (400., 0.16), (800., 0.), (900., 0.)] {
            assert!((title_exit_music_scale(ms) - expected).abs() < 1e-12);
        }
    }

    #[test]
    fn entry_has_disjoint_source_ranges() {
        assert_eq!(TitleFrame::entry(400.), TitleFrame::Creator(1.));
        match TitleFrame::entry(1400.) {
            TitleFrame::Trails(x) => for (actual, expected) in x.into_iter().zip([350., 570., 830.]) {
                assert!((actual - expected).abs() < 1e-9);
            },
            other => panic!("{other:?}"),
        }
        match TitleFrame::entry(1950.) {
            TitleFrame::Trails(x) => for (actual, expected) in x.into_iter().zip([-150., -145., -105.]) {
                assert!((actual - expected).abs() < 1e-9);
            },
            other => panic!("{other:?}"),
        }
        assert!(matches!(TitleFrame::entry(2099.), TitleFrame::Trails(_)));
        assert_eq!(TitleFrame::entry(2100.), TitleFrame::Single);
        assert_eq!(TitleFrame::entry(2200.), TitleFrame::Blank);
        assert!(matches!(TitleFrame::entry(2400.), TitleFrame::Wordmark { zoom, .. } if zoom == 1390.));
    }

    #[test]
    fn menu_landing_uses_the_source_20_side_ring_equations_and_settlement() {
        let apex = menu_landing_slots(0.);
        assert_eq!(apex, [1., 360., -144., 144., 150., 300.]);
        let pulse = menu_landing_slots(200.);
        assert!((pulse[1] - 160.).abs() < 1e-9);
        assert!((pulse[2] + 64.).abs() < 1e-9);
        assert!((pulse[3] - 64.).abs() < 1e-9);
        assert_eq!(pulse[4..], [190., 220.]);
        assert_eq!(menu_landing_slots(390.)[5], 1.);
        assert_eq!(menu_landing_slots(400.)[4..], [0., 0.]);
        assert_eq!(menu_landing_slots(600.), [1., 0., 0., 0., 0., 0.]);
        assert_eq!(menu_landing_slots(600.001), [0.; 6]);
    }

    #[test]
    fn start_uses_exit_only_and_finishes_at_source_boundary() {
        assert_eq!(TitleFrame::exit(0.), TitleFrame::Leaving { x:-150., y:-50., size:50., angle:0. });
        assert_eq!(TitleFrame::exit(500.), TitleFrame::Leaving { x:-100., y:-25., size:550., angle:125. });
        assert!(matches!(TitleFrame::exit(800.), TitleFrame::Leaving { .. }));
        assert_eq!(TitleFrame::exit(801.), TitleFrame::Departed);
    }
}
