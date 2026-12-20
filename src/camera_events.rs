//! Re:LASER chart camera state, separate from the renderer's projection.
use std::cell::RefCell;

const DEFAULT: [f64; 6] = [0., 130., -200., 0., -15., 0.];
const MAX_EVENTS: usize = 250_000;

#[derive(Clone, Copy)]
enum Kind { Move, Absolute, Reset }

struct Event {
    start: f64,
    duration: f64,
    absolute: bool,
    value: [f64; 6],
}

struct CameraTrack {
    pose: [f64; 6],
    events: Vec<Event>,
    next: usize,
    active: Vec<usize>,
}

impl Default for CameraTrack {
    fn default() -> Self {
        Self { pose: DEFAULT, events: Vec::new(), next: 0, active: Vec::new() }
    }
}

impl CameraTrack {
    fn add(&mut self, start: f64, duration: f64, kind: Kind, mut value: [f64; 6], mirror: bool) -> bool {
        if !start.is_finite() || !duration.is_finite() || duration < 0. ||
            !(start + duration).is_finite() || !value.iter().all(|v| v.is_finite()) ||
            self.events.len() >= MAX_EVENTS {
            return false;
        }
        if matches!(kind, Kind::Reset) {
            for (v, base) in value.iter_mut().zip(DEFAULT) { *v += base; }
        }
        // The original mirrors one-based parameter indices 1, 4 and 6.
        if mirror {
            for i in [0, 3, 5] { value[i] = -value[i]; }
        }
        self.events.push(Event {start, duration, absolute: !matches!(kind, Kind::Move), value});
        true
    }

    fn reset(&mut self) {
        self.pose = DEFAULT;
        self.active.clear();
        self.next = 0;
    }

    fn step(&mut self, previous: f64, beat: f64) -> bool {
        if previous.is_nan() || !beat.is_finite() || previous > beat { return false; }
        // Loader appends in source order. Scratch stops scanning at the first
        // event whose starting beat has not been passed, even at equality.
        while self.events.get(self.next).is_some_and(|event| beat > event.start) {
            self.active.push(self.next);
            self.next += 1;
        }
        self.active.retain(|&index| {
            let Event {start, duration, absolute, value} = self.events[index];
            let end = start + duration;
            for (axis, v) in self.pose.iter_mut().zip(value) {
                if absolute {
                    let from = previous.max(start);
                    let mapped_delta = (v - *axis) * ((beat - from) / (end - from));
                    // Scratch arithmetic converts intermediate NaN to 0 when
                    // adding; CLOSE then clamps to the two output endpoints.
                    let delta = if mapped_delta.is_nan() {0.} else {mapped_delta};
                    *axis = (*axis + delta).clamp((*axis).min(v), (*axis).max(v));
                } else if duration == 0. {
                    *axis += v;
                } else {
                    let elapsed = beat.clamp(start, end) - previous.clamp(start, end);
                    *axis += v / duration * elapsed;
                }
            }
            // The source discards only strictly after the end, not at it.
            beat <= end
        });
        true
    }
}


thread_local! { static TRACK: RefCell<CameraTrack> = RefCell::new(CameraTrack::default()); }

#[no_mangle]
pub extern "C" fn camera_events_clear() {
    TRACK.with(|track| *track.borrow_mut() = CameraTrack::default());
}

#[no_mangle]
pub extern "C" fn camera_events_reset() {
    TRACK.with(|track| track.borrow_mut().reset());
}

#[no_mangle]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn camera_event_add(
    start: f64, duration: f64, kind: u32, x: f64, y: f64, z: f64,
    rx: f64, ry: f64, rz: f64, mirror: u32
) -> u32 {
    let kind = match kind {0 => Kind::Move, 1 => Kind::Absolute, 2 => Kind::Reset, _ => return 0};
    TRACK.with(|track| track.borrow_mut().add(start, duration, kind, [x,y,z,rx,ry,rz], mirror != 0) as u32)
}

#[no_mangle]
pub extern "C" fn camera_events_tick(previous_beat: f64, beat: f64) -> u32 {
    TRACK.with(|track| track.borrow_mut().step(previous_beat, beat) as u32)
}

#[no_mangle]
pub extern "C" fn camera_event_axis(axis: usize) -> f64 {
    TRACK.with(|track| track.borrow().pose.get(axis).copied().unwrap_or(f64::NAN))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn start_is_strict_and_overlapping_events_run_in_source_order() {
        let mut track = CameraTrack::default();
        assert!(track.add(0., 2., Kind::Move, [8.,0.,0.,0.,0.,0.], false));
        assert!(track.add(0., 2., Kind::Absolute, [4.,130.,-200.,0.,-15.,0.], false));
        track.step(-1., 0.);
        assert_eq!(track.pose, DEFAULT);
        track.step(0., 1.);
        assert_eq!(track.pose[0], 4.);
        track.step(1., 2.);
        assert_eq!(track.pose[0], 4.);
        track.step(2., 3.);
        assert_eq!(track.pose[0], 4.);
        assert!(track.active.is_empty());
    }

    #[test]
    fn instant_move_runs_once_reset_offsets_mirror_and_restart() {
        let mut track = CameraTrack::default();
        track.add(-1., 0., Kind::Move, [3.,0.,0.,0.,0.,0.], false);
        track.add(1., 0., Kind::Reset, [3.,2.,1.,5.,6.,7.], true);
        track.step(-2., 0.);
        assert_eq!(track.pose[0], 3.);
        track.step(0., 1.);
        assert_eq!(track.pose[0], 3.);
        track.step(1., 1.001);
        assert_eq!(track.pose, [-3., 132., -199., -5., -9., -7.]);
        track.step(1.001, 2.);
        assert_eq!(track.pose[0], -3.);
        assert!(!track.step(2., 1.));
        track.reset();
        assert_eq!(track.pose, DEFAULT);
        track.step(-2., 0.);
        assert_eq!(track.pose[0], 3.);
    }
}
