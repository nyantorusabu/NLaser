//! Re:LASER OPTION.draw iD/Ux/Uy, jT..j), UZ; UI.button n%/aE-.
use std::cell::Cell;

const BACK: u32 = 1;
const LAST_CAPTION: u32 = 10;

fn focus_frame(control: u32) -> [f64; 8] {
    let caption = if control <= LAST_CAPTION { control } else { 0 };
    let back_size = if caption == BACK { 360. } else { 400. };
    // UE sizes the original 2x key bitmap at 800/720 percent.
    let lane = if (4..=7).contains(&caption) { caption - 3 } else { 0 };
    let scale = if lane != 0 { 720. } else { 800. };
    // The six-pixel keys are rasterized to the nearest whole stage pixel
    // (720% on a 2x bitmap gives 21.6 -> 22); CSS still scales the stage.
    let key_focus_size = (6_f64 * scale / 200.).round() * 8. / 6.;
    // out/Tout changes with the very same focus state, not a page tween.
    [f64::from(caption), back_size, 55., 267.5, 345., 10.5, f64::from(lane), key_focus_size]
}

thread_local! {
    static SETTINGS: Cell<[f64; 8]> = const { Cell::new([0.; 8]) };
}

/// Slots: [caption index, Back icon size, rail paint width, caption x/y/size, focused lane and size].
#[no_mangle]
pub extern "C" fn settings_focus_frame(control: u32) -> *const f64 {
    SETTINGS.with(|frame| { frame.set(focus_frame(control)); frame.as_ptr().cast() })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn source_focus_scales_only_the_focused_icon() {
        assert_eq!(focus_frame(0),[0.,400.,55.,267.5,345.,10.5,0.,32.]);
        assert_eq!(focus_frame(BACK),[1.,360.,55.,267.5,345.,10.5,0.,32.]);
        for part in 2..=9 { assert_eq!(focus_frame(part)[0..2],[f64::from(part),400.]); }
        assert_eq!(focus_frame(4)[6..],[1.,22.*8./6.]);
        assert_eq!(focus_frame(7)[6..],[4.,22.*8./6.]);
        assert_eq!(focus_frame(10)[0],10.);
        assert_eq!(focus_frame(11),focus_frame(0));
    }
}
