//! Re:LASER MENU.musicController.set/draw. The browser owns only audio I/O.
//! Source: main's aGG/). and aGi/bO: in pinned Scratch project 388537072.
const CHANGE_PER_MS: f64 = 0.0015; // bO=
const SETTINGS_PER_MS: f64 = 0.0007; // bO|
const EXIT_FADE_SECONDS: f64 = 0.8; // bPg

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MenuScreen {
    Selection,
    Settings,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cue {
    Keep,
    Replace(Option<u32>),
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct MusicFrame {
    pub cue: Cue,
    pub gain: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct MenuMusic {
    desired: Option<u32>,
    current: Option<u32>,
    change_gain: f64,
    settings_gain: f64,
}

impl MenuMusic {
    pub fn reset() -> Self {
        Self { desired: None, current: None, change_gain: 1.0, settings_gain: 0.5 }
    }

    pub fn request(&mut self, track: Option<u32>) {
        self.desired = track;
    }

    pub fn replay(&mut self) {
        self.current = None;
        self.change_gain = 0.0;
        self.settings_gain = 0.5;
    }

    pub fn prepare_fade(&mut self) {
        self.change_gain = 1.0;
        self.settings_gain = 1.0;
    }

    fn settled(&self, screen: MenuScreen) -> bool {
        self.current == self.desired && self.change_gain == 1.0
            && self.settings_gain == if screen == MenuScreen::Settings { 1.0 } else { 0.5 }
    }

    pub fn step(
        &mut self, delta_ms: f64, screen: MenuScreen, music_percent: f64,
        exit_elapsed_seconds: Option<f64>,
    ) -> MusicFrame {
        let dt = if delta_ms.is_finite() { delta_ms.max(0.0) } else { 0.0 };
        let direction = if self.current == self.desired { 1.0 } else { -1.0 };
        self.change_gain = (self.change_gain + direction * dt * CHANGE_PER_MS).clamp(0.0, 1.0);
        let cue = if self.change_gain == 0.0 {
            self.current = self.desired;
            Cue::Replace(self.current)
        } else {
            Cue::Keep
        };
        let modifier = if screen == MenuScreen::Settings { 1.0 } else { -1.0 };
        self.settings_gain = (self.settings_gain + modifier * dt * SETTINGS_PER_MS).clamp(0.5, 1.0);
        let exit_scale = exit_elapsed_seconds.filter(|v| v.is_finite())
            .map_or(1.0, |v| (1.0 - v / EXIT_FADE_SECONDS).clamp(0.0, 1.0));
        let percent = if music_percent.is_finite() { music_percent.clamp(0.0, 100.0) } else { 0.0 };
        MusicFrame { cue, gain: self.change_gain * self.settings_gain * percent / 100.0 * exit_scale }
    }
}


use std::cell::{Cell, RefCell};
thread_local! {
    static MENU: RefCell<MenuMusic> = RefCell::new(MenuMusic::reset());
    static GAIN: Cell<f64> = const { Cell::new(0.0) };
}

#[no_mangle]
pub extern "C" fn menu_music_reset() {
    MENU.with(|m| *m.borrow_mut() = MenuMusic::reset());
}

#[no_mangle]
pub extern "C" fn menu_music_request(track: u32) {
    MENU.with(|m| m.borrow_mut().request((track != 0).then_some(track)));
}

#[no_mangle]
pub extern "C" fn menu_music_replay() { MENU.with(|m| m.borrow_mut().replay()); }

#[no_mangle]
pub extern "C" fn menu_music_prepare_fade() { MENU.with(|m| m.borrow_mut().prepare_fade()); }

// Zero = stop, positive = song handle, -1 = no cue.
#[no_mangle]
pub extern "C" fn menu_music_step(delta_ms: f64, settings: bool, volume: f64, exit_s: f64) -> i32 {
    let frame = MENU.with(|m| m.borrow_mut().step(delta_ms,
        if settings { MenuScreen::Settings } else { MenuScreen::Selection }, volume,
        (exit_s >= 0.0).then_some(exit_s)));
    GAIN.with(|g| g.set(frame.gain));
    match frame.cue { Cue::Keep => -1, Cue::Replace(track) => track.unwrap_or(0) as i32 }
}

#[no_mangle]
pub extern "C" fn menu_music_settled(settings: bool) -> bool {
    MENU.with(|m| m.borrow().settled(if settings { MenuScreen::Settings } else { MenuScreen::Selection }))
}

#[no_mangle]
pub extern "C" fn menu_music_gain() -> f64 { GAIN.with(Cell::get) }

#[cfg(test)]
mod tests {
    use super::*;

    fn near(value: f64, expected: f64) {
        assert!((value - expected).abs() < 1e-12, "got {value}, expected {expected}");
    }

    #[test]
    fn change_track_only_at_scratch_gain_zero_and_fade_in_next_frame() {
        let mut m = MenuMusic::reset();
        m.request(Some(23));
        let first = m.step(600.0, MenuScreen::Selection, 20.0, None);
        assert_eq!(first.cue, Cue::Keep);
        near(first.gain, 0.01);
        assert_eq!(m.step(66.0, MenuScreen::Selection, 20.0, None).cue, Cue::Keep);
        let changed = m.step(1.0, MenuScreen::Selection, 20.0, None);
        assert_eq!(changed.cue, Cue::Replace(Some(23)));
        near(changed.gain, 0.0);
        let next = m.step(100.0, MenuScreen::Selection, 20.0, None);
        assert_eq!(next.cue, Cue::Keep);
        near(next.gain, 0.015);
    }

    #[test]
    fn settings_moves_from_half_to_full_without_restart_and_exit_fades_in_800ms() {
        let mut m = MenuMusic::reset();
        m.request(Some(7));
        m.step(1000.0, MenuScreen::Selection, 40.0, None);
        let option = m.step(500.0, MenuScreen::Settings, 40.0, None);
        assert_eq!(option.cue, Cue::Keep);
        near(option.gain, 0.255);
        let full = m.step(1000.0, MenuScreen::Settings, 40.0, None);
        near(full.gain, 0.4);
        m.prepare_fade();
        near(m.step(0.0, MenuScreen::Selection, 40.0, Some(0.4)).gain, 0.2);
        near(m.step(0.0, MenuScreen::Selection, 40.0, Some(0.8)).gain, 0.0);
        m.replay();
        assert_eq!(m.step(16.0, MenuScreen::Selection, 40.0, None).cue, Cue::Replace(Some(7)));
    }
}
