mod build_version;
mod camera_events;
mod links;
mod menu_motion;
mod menu_music;
mod result_motion;
mod result_offset;
mod score;
mod settings_motion;
mod title;
use links::{Links,Progress};
use result_offset::OffsetAverage;
use std::cell::RefCell;
use std::cmp::Reverse;
use std::collections::BinaryHeap;
const JUST: f64 = 66.;
const FAR: f64 = 100.;
const MISS: f64 = 133.;
const HOLD: f64 = 200.;
#[derive(Clone, Copy, Debug)]
struct Note { beat: f64, time: f64, z: f64, lane: f64, width: f64, head: bool, state: u8, handled: bool }
#[derive(Clone, Copy, Debug)]
struct Marker { at: f64, value: f64, base: f64 }
#[derive(Clone, Copy, Debug)]
struct Feedback { kind: u8, from: usize, to: usize, fraction: f64 }

fn clock(markers: &[Marker], at: f64) -> f64 {
    let i = markers.partition_point(|m| m.at <= at).saturating_sub(1);
    let anchor = clock_anchor(markers, i);
    anchor.base + (at - anchor.at) * markers[i].value
}
fn clock_anchor(markers: &[Marker], i: usize) -> Marker {
    // The initial marker is a sentinel far from ordinary chart beats.
    // Evaluate its segment backwards from the first real boundary instead.
    markers[if i == 0 && markers.len() > 1 { 1 } else { i }]
}
fn prepare(markers: &mut Vec<Marker>) {
    markers.sort_by(|a, b| a.at.total_cmp(&b.at));
    let mut zero = markers.partition_point(|m| m.at <= 0.) - 1;
    if markers[zero].at != 0. {
        zero += 1;
        markers.insert(zero, Marker { at: 0., value: markers[zero - 1].value, base: 0. });
    }
    // Anchor the integral at zero. Starting at the distant sentinel and
    // subtracting its origin erases small deltas before fast scroll events.
    markers[zero].base = 0.;
    for i in (0..zero).rev() {
        let next = markers[i+1];
        markers[i].base = next.base - (next.at - markers[i].at) * markers[i].value;
    }
    for i in zero+1..markers.len() {
        let p = markers[i-1];
        markers[i].base = p.base + (markers[i].at - p.at) * p.value;
    }
}
#[derive(Default)]
struct Engine {
    notes: Vec<Note>, order: Vec<usize>, tempo: Vec<Marker>, speed: Vec<Marker>,
    offset: f64, cursor: usize, just: u32, far: u32, miss: u32,
    combo: u32, best: u32, last: u8, delta: f64, input: u8,
    pairs: Vec<(usize,usize)>, links: Links, progress: Vec<Progress>,
    incoming_open: Vec<usize>, active: Vec<usize>, last_time: Option<f64>,
    order_position: Vec<usize>, expired_unblocked: BinaryHeap<Reverse<usize>>,
    deferred_unblocked: BinaryHeap<Reverse<usize>>, revisiting: Option<usize>,
    // Targets whose incoming link started in a skipped intro/practice region:
    // they behave as ordinary notes instead of held link joints.
    detached: Vec<bool>,
    // (note, kind, log_note, signed error ms, source: 1=manual press incl. link
    // head, 2=held link completion, 3=link break/target miss, 4=note timeout/far miss)
    judgments: Vec<(usize,u8,usize,f64,u8)>,
    feedback: Vec<Feedback>,
    offset_average: OffsetAverage,
    touch_notes: Vec<usize>, touch_links: Vec<usize>,
    touch_started_in: Vec<u64>, judge_serial: u64,
    // Edges a tap claimed whole (head + exact-listed relays): the tap holds
    // them to completion, so their targets score JUST at their times even
    // though the finger is gone. Indexed by edge, like touch_started_in.
    tap_held: Vec<bool>,
    // NODENOTE lenient spans (t0Ms, t1Ms, lane0, lane1): while a lenient
    // long's band overlaps the pressed lane, pure taps on that lane grade
    // JUST within +/-100ms. Fed per chart; empty for every other chart.
    lenient_spans: Vec<(f64,f64,f64,f64)>,
}
impl Engine {
    fn configure(&mut self, bpm: f64, offset: f64) {
        *self = Self { offset, ..Self::default() };
        self.tempo.push(Marker{at:-1e6,value:60_000./bpm,base:0.});
        self.speed.push(Marker{at:-1e6,value:1.,base:0.});
    }
    fn compile(&mut self) {
        prepare(&mut self.tempo);
        for m in &mut self.speed {
            if m.at > -1e6 { m.at = clock(&self.tempo,m.at); }
        }
        prepare(&mut self.speed);
        for n in &mut self.notes {
            n.time = self.offset + clock(&self.tempo,n.beat);
            n.z = clock(&self.speed,n.time-self.offset);
        }
        self.order = (0..self.notes.len()).collect();
        self.order.sort_by(|&a,&b| self.notes[a].time.total_cmp(&self.notes[b].time));
        self.order_position.resize(self.notes.len(),0);
        for (position,&index) in self.order.iter().enumerate() {self.order_position[index]=position;}
        self.links=Links::build(self.notes.len(),self.pairs.iter().copied());
        self.reset();
    }
    fn reset(&mut self) {
        self.cursor=0; self.just=0; self.far=0; self.miss=0;
        self.combo=0; self.best=0; self.last=0; self.delta=0.; self.input=0;
        self.last_time=None; self.judgments.clear(); self.feedback.clear();
        self.offset_average=OffsetAverage::default();
        self.touch_notes.clear(); self.touch_links.clear();
        self.judge_serial=0;
        self.touch_started_in.clear();self.touch_started_in.resize(self.links.edges.len(),0);
        self.tap_held.clear();self.tap_held.resize(self.links.edges.len(),false);
        for n in &mut self.notes { n.state=0; n.handled=false; }
        self.active.clear();
        self.expired_unblocked.clear();
        self.deferred_unblocked.clear();
        self.revisiting=None;
        self.detached.clear();
        self.detached.resize(self.notes.len(),false);
        self.progress.resize(self.links.edges.len(),Progress::Pending);
        self.progress.fill(Progress::Pending);
        self.incoming_open.clear();
        self.incoming_open.extend(self.links.incoming.iter().map(Vec::len));
    }
    // SKIP INTRO / PRACTICE rewind: notes strictly before `threshold` (the same
    // authored note-time axis as note_time(), i.e. chart offset + chart ms) are
    // passed without a judgement, score penalty or combo break. Links touching
    // a skipped note finish without scoring; a remaining target whose incoming
    // links all came from skipped notes is detached and played as a normal note.
    fn skip_before(&mut self, threshold: f64) -> usize {
        if !threshold.is_finite() { return 0; }
        let count=self.notes.len();
        let mut skipped=vec![false;count];
        let mut total=0usize;
        for (i,n) in self.notes.iter_mut().enumerate() {
            if n.time<threshold { n.handled=true; n.state=5; skipped[i]=true; total+=1; }
        }
        if total==0 { return 0; }
        self.detached.resize(count,false);
        let mut skipped_incoming=vec![0usize;count];
        let mut playable_incoming=vec![0usize;count];
        for (index,edge) in self.links.edges.iter().enumerate() {
            if skipped[edge.from]||skipped[edge.to] {
                self.progress[index]=Progress::Done;
                if skipped[edge.from]&&!skipped[edge.to] {skipped_incoming[edge.to]+=1;}
            } else {
                playable_incoming[edge.to]+=1;
            }
        }
        for to in 0..count {
            if skipped[to] {self.incoming_open[to]=0;continue;}
            self.incoming_open[to]=playable_incoming[to];
            if skipped_incoming[to]>0&&playable_incoming[to]==0&&!self.links.incoming[to].is_empty() {
                self.detached[to]=true;
            }
        }
        self.active.clear();
        total
    }
    fn score(&mut self, note: usize, kind: u8, delta: f64, log_note: usize, source: u8) {
        // The fourth field is the timing error used by the timing bar and Just%:
        // manual presses record t - note.time, while a link completed while held
        // has no independent press and is recorded as 0 ms (see finish_link).
        // The fifth field lets the timing bar keep manual presses and tap misses
        // while excluding Long continuation/completion/target misses.
        self.judgments.push((note,kind,log_note,delta,source));
        // A held link completion scores but does not create a success label.
        // Actual presses still show feedback. MISS glyphs come from the
        // separate head-timeout and broken-link paths to avoid duplicates.
        if source==1 && kind!=4 {self.feedback.push(Feedback{kind,from:note,to:note,fraction:0.});}
        self.last=kind; self.delta=delta;
        match kind {
            1 => {self.just+=1; self.combo+=1;}
            2|3 => {self.far+=1; self.combo+=1;}
            _ => {self.miss+=1; self.combo=0;}
        }
        self.best=self.best.max(self.combo);
    }
    fn lane_hits(mask:u8, center:f64, width:f64)->bool {
        (0..4).any(|k| mask&(1<<k)!=0 && (center-(k as f64+1.)).abs() < (width.max(0.12)+1.)/2.-0.00001)
    }
    fn start_links(&mut self, from:usize, covered:f64, touch:bool) {
        for &i in &self.links.outgoing[from] {
            if self.progress[i]==Progress::Pending {
                self.progress[i]=Progress::Active(covered);
                if touch {self.touch_started_in[i]=self.judge_serial;}
                self.active.push(i);
            }
        }
    }
    fn tap_hold_chain(&mut self, from:usize, t:f64, exact_notes:&[usize]) {
        // A tap that claims a link head claims the whole stroke: every edge
        // on the path from `from` through exact-listed joints is held by
        // the tap, so its targets complete JUST at their times even though
        // the finger is gone. Edges off that path keep hold semantics (an
        // uncovered touch-started link still breaks).
        let mut stack=vec![from];
        let mut seen=vec![false;self.notes.len()];
        while let Some(cur)=stack.pop() {
            if seen[cur] {continue}
            seen[cur]=true;
            for &e in &self.links.outgoing[cur] {
                let to=self.links.edges[e].to;
                if exact_notes.binary_search(&to).is_err() {continue}
                if self.progress[e]==Progress::Pending {
                    self.progress[e]=Progress::Active(t);
                    self.touch_started_in[e]=self.judge_serial;
                    self.active.push(e);
                } else if self.touch_started_in[e]==0 {
                    self.touch_started_in[e]=self.judge_serial;
                }
                self.tap_held[e]=true;
                stack.push(to);
            }
        }
    }
    fn finish_link(&mut self, i:usize, kind:u8, t:f64, continuation_coverage:f64, log_note:Option<usize>) {
        self.progress[i]=Progress::Done;
        let to=self.links.edges[i].to;
        self.incoming_open[to]-=1;
        // Holding a link to completion is a JUST judgement without a new press;
        // its timing is the authored target time, so it contributes 0 ms error.
        // Broken links and misses keep their time difference for diagnostics.
        let error=if kind==1 {0.} else {t-self.notes[to].time};
        let source=if kind==1 {2} else {3};
        self.score(to,kind,error,log_note.unwrap_or(to),source);
        if kind==1 && !self.notes[to].handled {
            self.notes[to].handled=true;
            self.notes[to].state=1;
            self.start_links(to,continuation_coverage,self.touch_started_in[i]!=0);
        } else if self.incoming_open[to]==0 && !self.notes[to].handled {
            if self.links.outgoing[to].is_empty() {
                self.notes[to].handled=true;
                self.notes[to].state=4;
            } else if self.order_position[to]<self.cursor {
                let position=self.order_position[to];
                if self.revisiting.is_some_and(|current|position>current) {
                    self.expired_unblocked.push(Reverse(position));
                } else {
                    self.deferred_unblocked.push(Reverse(position));
                }
            }
        }
    }
    fn miss_note(&mut self, from:usize, t:f64) {
        self.notes[from].handled=true;
        self.notes[from].state=4;
        self.feedback.push(Feedback{kind:4,from,to:from,fraction:0.});
        // A missed independent note counts once. Its immediate links each miss
        // separately; a downstream joint can still be picked up without a head hit.
        if self.links.incoming[from].is_empty()||self.detached.get(from).copied().unwrap_or(false) {self.score(from,4,t-self.notes[from].time,from,4);}
        for j in 0..self.links.outgoing[from].len() {
            let i=self.links.outgoing[from][j];
            if self.progress[i]==Progress::Pending {
                // An unstarted link scores at its target but is logged at its missed head.
                self.finish_link(i,4,t,t,Some(from));
            }
        }
    }
    fn link_fraction(&self,i:usize,t:f64)->f64 {
        let edge=self.links.edges[i];
        let p=self.notes[edge.from]; let n=self.notes[edge.to];
        let duration=n.time-p.time;
        if duration==0. {if t<n.time {0.} else {1.}}
        else {((t-p.time)/duration).clamp(0.,1.)}
    }
    fn link_geometry(&self,i:usize,t:f64)->(f64,f64) {
        let edge=self.links.edges[i];
        let p=self.notes[edge.from]; let n=self.notes[edge.to];
        let f=self.link_fraction(i,t);
        (p.lane+(n.lane-p.lane)*f,p.width+(n.width-p.width)*f)
    }
    fn miss_unblocked(&mut self,t:f64) {
        // Scratch sweeps the remaining rows in order once per frame: releasing
        // an already-visited row does not rewind that sweep. Revisit just those
        // rows, in order, before advancing through the normal cursor again.
        std::mem::swap(&mut self.expired_unblocked,&mut self.deferred_unblocked);
        while let Some(Reverse(position))=self.expired_unblocked.pop() {
            let i=self.order[position];
            self.revisiting=Some(position);
            if !self.notes[i].handled {self.miss_note(i,t);}
        }
        self.revisiting=None;
    }
    fn moving_lanes(&self,t:f64)->u8 {
        let mut mask=0;
        for &i in &self.active {
            let edge=self.links.edges[i];
            if (self.notes[edge.from].lane-self.notes[edge.to].lane).abs()<0.001 {continue}
            let (lane,width)=self.link_geometry(i,t);
            for k in 0..4 {
                if Self::lane_hits(1<<k,lane,width) {mask|=1<<k;}
            }
        }
        mask
    }
    fn update_links(&mut self,t:f64,held:u8,half_frame:f64,exact_links:&[usize]) {
        let (mut read,mut written)=(0,0);
        // New outgoing links are appended in source order. Equal-time joints
        // can pass through a chain this frame, but each edge is processed once.
        while let Some(&i)=self.active.get(read) {
            read+=1;
            let Progress::Active(last_covered)=self.progress[i] else {continue};
            let to=self.links.edges[i].to;
            let (lane,width)=self.link_geometry(i,t);
            let touch=self.touch_started_in[i]!=0;
            let covered=if touch {exact_links.binary_search(&i).is_ok()||self.tap_held[i]} else {Self::lane_hits(held,lane,width)};
            // Newly started edges have not appeared in the prior painted frame.
            // After that sample, Note links must stay physically covered in x/y.
            if touch&&!covered&&self.touch_started_in[i]!=self.judge_serial {
                let edge=self.links.edges[i];
                self.feedback.push(Feedback{kind:4,from:edge.from,to,fraction:self.link_fraction(i,t)});
                self.finish_link(i,4,t,last_covered,None);
            } else if self.notes[to].time-t<half_frame || self.notes[to].time<=t {
                self.finish_link(i,1,t,if covered {t} else {last_covered},None);
            } else if covered {
                self.progress[i]=Progress::Active(t);
                self.active[written]=i;
                written+=1;
            } else if t-last_covered>HOLD {
                let edge=self.links.edges[i];
                self.feedback.push(Feedback{kind:4,from:edge.from,to,fraction:self.link_fraction(i,t)});
                self.finish_link(i,4,t,last_covered,None);
            } else {
                self.active[written]=i;
                written+=1;
            }
        }
        self.active.truncate(written);
    }
    fn touch_candidate(&self,i:usize)->bool {
        // A linked note is tappable while its incoming link is still open:
        // the tap resolves the chain at the note (see judge_inputs). Only
        // handled notes are never candidates.
        self.notes.get(i).is_some_and(|n| !n.handled && (self.incoming_open.get(i)==Some(&0) || !self.links.incoming[i].is_empty()))
    }
    fn manual_hit(&mut self,i:usize,t:f64,on_moving_link:bool,touch:bool,lenient:bool) {
        let n=self.notes[i];
        let dt=t-n.time;
        let head=n.head||!self.links.outgoing[i].is_empty();
        // A lenient press grades JUST within the FAR window and never
        // feeds the offset average: the original records no timing error
        // for a relaxed tap (judgeSession records errMs null).
        let kind=if lenient && dt.abs()<=FAR {1}
            else if dt.abs()>FAR {4}
            else if head||on_moving_link||dt.abs()<=JUST {1}
            else if dt<0. {2} else {3};
        if kind==4 {self.miss_note(i,t);}
        else {
            self.notes[i].state=kind;
            self.notes[i].handled=true;
            if !lenient {self.offset_average.observe_manual_hit(n.time-self.offset,t-self.offset);}
            self.score(i,kind,if lenient {0.} else {dt},i,1);
            if head {self.start_links(i,t,touch);}
        }
    }
    // NODENOTE isLenientLongPress: the band of a lenient long (its segment
    // over [t-100ms, t+100ms]) overlaps key k's lane region (center k+1,
    // +/-0.75 lane, inclusive of the epsilon). Same-beat spans have t0==t1
    // and band over their full x range while |t-t0|<=100ms.
    fn lenient_for_key(&self,k:usize,t:f64)->bool {
        let (lo,hi)=(k as f64+1.-0.75-1e-6,k as f64+1.+0.75+1e-6);
        for &(t0,t1,l0,l1) in &self.lenient_spans {
            if t<t0-100. || t>t1+100. {continue}
            let (a,b)=if t1<=t0 {(l0.min(l1),l0.max(l1))} else {
                let f0=((t-100.-t0)/(t1-t0)).clamp(0.,1.);
                let f1=((t+100.-t0)/(t1-t0)).clamp(0.,1.);
                let x0=l0+(l1-l0)*f0;
                let x1=l0+(l1-l0)*f1;
                (x0.min(x1),x0.max(x1))
            };
            if a<=hi && b>=lo {return true}
        }
        false
    }
    fn is_pure_tap(&self,i:usize)->bool {
        self.links.incoming[i].is_empty() && self.links.outgoing[i].is_empty()
    }
    fn judge_frame(&mut self,t:f64,held:u8,pressed:u8) {
        self.judge_inputs(t,held,pressed,&[],&[]);
    }
    fn judge_touch_frame(&mut self,t:f64,held:u8,pressed:u8) {
        let (mut notes,mut links)=(std::mem::take(&mut self.touch_notes),std::mem::take(&mut self.touch_links));
        notes.sort_unstable();
        links.sort_unstable();
        self.judge_inputs(t,held,pressed,&notes,&links);
        notes.clear();links.clear();
        self.touch_notes=notes;self.touch_links=links;
    }
    fn judge_inputs(&mut self,t:f64,held:u8,pressed:u8,exact_notes:&[usize],exact_links:&[usize]) {
        self.judgments.clear();
        self.feedback.clear();
        self.judge_serial+=1;
        self.input=held;
        let half_frame=self.last_time.map_or(0.,|previous|(t-previous).max(0.)*0.5);
        self.last_time=Some(t);
        let moving=if pressed==0 {0} else {self.moving_lanes(t)};
        // Lenient spans are per pressed lane: a tap on a lane overlapped
        // by a lenient band grades JUST within +/-100ms. Only pure taps
        // (no incoming or outgoing link) ever take the relaxed grade.
        let mut lenient_mask=0u8;
        for k in 0..4 {if pressed>>k&1==1 && self.lenient_for_key(k,t) {lenient_mask|=1<<k;}}
        let mut ceiling=[f64::INFINITY;4];
        self.miss_unblocked(t);
        for j in self.cursor..self.order.len() {
            let i=self.order[j]; let n=self.notes[i];
            if n.time>t+MISS {break}
            if n.time<t-MISS {self.cursor=j+1;}
            if n.handled {continue}
            let dt=t-n.time;
            if dt>MISS {
                // A note whose incoming link is still open is not missed
                // directly: its judgement arrives through the link (a held
                // completion, a break, or the head's miss). Only a note
                // with no open incoming link times out here.
                if self.incoming_open[i]==0 {self.miss_note(i,t);}
                continue;
            }
            let exact=exact_notes.binary_search(&i).is_ok();
            if !self.links.incoming[i].is_empty()&&!self.detached.get(i).copied().unwrap_or(false) {
                if exact && dt.abs()<=FAR {
                    // A direct tap on a linked note resolves the chain here.
                    // The old half-frame gate below only fits inputs that
                    // persist across frames (a held lane key); a tap is one
                    // frame, so an early tap inside the window was dropped
                    // and the note could never be pressed. One tap scores
                    // the note once: when an incoming edge already resolved
                    // (its judgement stands, e.g. a broken link's MISS),
                    // restart the chain without scoring again; otherwise
                    // close the open incoming edges silently and score the
                    // tap itself like a link head, so the note is never
                    // judged twice and a later edge finish cannot re-score it.
                    let incoming=self.links.incoming[i].clone();
                    if incoming.iter().any(|&e| self.progress[e]==Progress::Done) {
                        self.notes[i].handled=true;
                        self.notes[i].state=1;
                        self.start_links(i,t,true);
                        self.tap_hold_chain(i,t,exact_notes);
                    } else {
                        for &e in &incoming {
                            if self.progress[e]!=Progress::Done {
                                self.progress[e]=Progress::Done;
                                self.incoming_open[i]=self.incoming_open[i].saturating_sub(1);
                            }
                        }
                        self.manual_hit(i,t,false,true,false);
                        self.tap_hold_chain(i,t,exact_notes);
                    }
                } else if self.incoming_open[i]==0 && n.time-t<half_frame && Self::lane_hits(held,n.lane,n.width) {
                    self.notes[i].handled=true;
                    self.notes[i].state=1;
                    self.start_links(i,t,false);
                }
                continue;
            }
            if self.incoming_open[i]>0 {continue}
            if exact {
                // A relaxed tap outside +/-100ms is not swept in at all:
                // the note stays pending instead of scoring a MISS.
                let lenient=lenient_mask!=0 && self.is_pure_tap(i);
                if lenient && dt.abs()>FAR {continue}
                self.manual_hit(i,t,false,true,lenient);
                // A badly timed tap grades MISS and its links already miss
                // with it; only a scored tap claims the stroke's relays.
                if self.notes[i].state!=4 {self.tap_hold_chain(i,t,exact_notes);}
                continue;
            }
            for (k,limit) in ceiling.iter_mut().enumerate() {
                let bit=1<<k;
                if pressed&bit==0 || n.time>*limit || !Self::lane_hits(bit,n.lane,n.width) {continue}
                let on_moving_link=moving&bit!=0;
                if on_moving_link && dt.abs()>FAR {continue}
                let lenient=lenient_mask&bit!=0 && self.is_pure_tap(i);
                if lenient && dt.abs()>FAR {continue}
                *limit=n.time;
                self.manual_hit(i,t,on_moving_link,false,lenient);
                break;
            }
        }
        self.update_links(t,held,half_frame,exact_links);
    }
    fn press(&mut self,k:u8,t:f64) {
        if k<4 {self.judge_frame(t,self.input|1<<k,1<<k);}
    }
}
thread_local! { static ENGINE: RefCell<Engine> = RefCell::new(Engine::default()); }
macro_rules! state { ($name:ident,$($body:tt)*)=>{ ENGINE.with(|e| {let mut borrow=e.borrow_mut();let $name=&mut *borrow;$($body)*}) }; }
#[no_mangle] pub extern "C" fn configure(bpm:f64,offset:f64) {state!(e,e.configure(bpm,offset))}
#[no_mangle] pub extern "C" fn tempo(beat:f64,bpm:f64) {state!(e,e.tempo.push(Marker{at:beat,value:60_000./bpm,base:0.}))}
#[no_mangle] pub extern "C" fn speed(beat:f64,mul:f64) {state!(e,e.speed.push(Marker{at:beat,value:mul,base:0.}))}
#[no_mangle] pub extern "C" fn note(beat:f64,lane:f64,width:f64) {state!(e,e.notes.push(Note{beat,time:0.,z:0.,lane,width,head:false,state:0,handled:false}))}
#[no_mangle] pub extern "C" fn link(from:usize,to:usize) {state!(e,e.pairs.push((from,to)))}
#[no_mangle] pub extern "C" fn recommended_offset_delta()->f64 {
    state!(e,e.offset_average.delta())
}
#[no_mangle] pub extern "C" fn chart_combo()->u32 {state!(e,e.links.chart_combo)}
#[no_mangle] pub extern "C" fn score_points(minus: bool)->f64 {
    state!(e,score::points(e.just,e.far,e.miss,e.links.chart_combo,minus) as f64)
}
#[no_mangle] pub extern "C" fn score_rank(minus: bool)->u8 {
    state!(e,score::rank_index(score::points(e.just,e.far,e.miss,e.links.chart_combo,minus)))
}
#[no_mangle] pub extern "C" fn link_done(i:usize)->bool {state!(e,e.progress.get(i)==Some(&Progress::Done))}
#[no_mangle] pub extern "C" fn active_link_count()->usize {state!(e,e.active.len())}
#[no_mangle] pub extern "C" fn active_link_index(i:usize)->usize {state!(e,e.active[i])}
#[no_mangle] pub extern "C" fn mark_head(index:usize) {state!(e, if let Some(n)=e.notes.get_mut(index){n.head=true})}
#[no_mangle] pub extern "C" fn lenient_span(t0:f64,t1:f64,lane0:f64,lane1:f64) {
    state!(e, e.lenient_spans.push((t0,t1,lane0,lane1)))
}
#[no_mangle] pub extern "C" fn compile() {state!(e,e.compile())}
#[no_mangle] pub extern "C" fn reset() {state!(e,e.reset())}
// Pass every note strictly before `time` (authored note time = offset + chart ms)
// without judging it. Returns how many notes were skipped.
#[no_mangle] pub extern "C" fn skip_before(time:f64)->usize {state!(e,e.skip_before(time))}
#[no_mangle] pub extern "C" fn tick(t:f64,mask:u8) {state!(e,e.judge_frame(t,mask,0))}
#[no_mangle] pub extern "C" fn press(k:u8,t:f64) {state!(e,e.press(k,t))}
#[no_mangle] pub extern "C" fn judge_frame(t:f64,held:u8,pressed:u8) {state!(e,e.judge_frame(t,held,pressed))}
#[no_mangle] pub extern "C" fn touch_note_candidate(i:usize)->bool {state!(e,e.touch_candidate(i))}
#[no_mangle] pub extern "C" fn touch_note_window_ms()->f64 {MISS}
#[no_mangle] pub extern "C" fn touch_link_active(i:usize)->bool {
    state!(e, e.touch_started_in.get(i).is_some_and(|&frame|frame!=0) && matches!(e.progress.get(i),Some(Progress::Active(_))))
}

#[no_mangle] pub extern "C" fn touch_note_press(i:usize) {
    state!(e, if i<e.notes.len() && e.touch_notes.len()<32 {e.touch_notes.push(i)})
}
#[no_mangle] pub extern "C" fn touch_link_cover(i:usize) {
    state!(e, if i<e.links.edges.len() && e.touch_links.len()<32 {e.touch_links.push(i)})
}
#[no_mangle] pub extern "C" fn judge_touch_frame(t:f64,held:u8,pressed:u8) {state!(e,e.judge_touch_frame(t,held,pressed))}

#[no_mangle] pub extern "C" fn stat(k:u8)->u32 {state!(e,match k {0=>e.just,1=>e.far,2=>e.miss,3=>e.combo,4=>e.best,5=>e.last as u32,_=>0})}
// Visual feedback consumes events from the exact judgment frame, not from note scans.
// Scratch does not show results while a backward-link revisit is outstanding.
#[no_mangle] pub extern "C" fn has_pending_judgment_revisit()->bool {
    state!(e,!e.deferred_unblocked.is_empty())
}
#[no_mangle] pub extern "C" fn judgment_count()->usize {state!(e,e.judgments.len())}
#[no_mangle] pub extern "C" fn judgment_note(i:usize)->usize {state!(e,e.judgments[i].0)}
#[no_mangle] pub extern "C" fn judgment_kind(i:usize)->u8 {state!(e,e.judgments[i].1)}
#[no_mangle] pub extern "C" fn judgment_log_note(i:usize)->usize {state!(e,e.judgments[i].2)}
#[no_mangle] pub extern "C" fn judgment_error_ms(i:usize)->f64 {state!(e,e.judgments[i].3)}
// Origin of a judgment: 1 manual press (tap or link head), 2 held link finish,
// 3 broken/missed link target, 4 timeout/far miss of a non-target note.
#[no_mangle] pub extern "C" fn judgment_source(i:usize)->u8 {state!(e,e.judgments[i].4)}
// Authored time (including chart offset) of a beat using the tempo clock.
// The inverse of chart_beat; used to size the BPM-relative four-beat lead-in.
#[no_mangle] pub extern "C" fn beat_time(beat:f64)->f64 {state!(e,e.offset+clock(&e.tempo,beat))}
// The current Miss judgement window in milliseconds (not a display setting).
#[no_mangle] pub extern "C" fn miss_window_ms()->f64 {MISS}
// A score event for each missed link does not imply a separate MISS glyph.
#[no_mangle] pub extern "C" fn feedback_count()->usize {state!(e,e.feedback.len())}
#[no_mangle] pub extern "C" fn feedback_kind(i:usize)->u8 {state!(e,e.feedback[i].kind)}
#[no_mangle] pub extern "C" fn feedback_from(i:usize)->usize {state!(e,e.feedback[i].from)}
#[no_mangle] pub extern "C" fn feedback_to(i:usize)->usize {state!(e,e.feedback[i].to)}
#[no_mangle] pub extern "C" fn feedback_fraction(i:usize)->f64 {state!(e,e.feedback[i].fraction)}
// Inverse of the strictly increasing tempo clock; never use the scroll clock.
#[no_mangle] pub extern "C" fn chart_beat(time:f64)->f64 {state!(e,{
    let ms=time-e.offset;
    let index=e.tempo.partition_point(|m|m.base<=ms).saturating_sub(1);
    e.tempo.get(index).map_or(f64::NAN, |m|{
        let anchor=clock_anchor(&e.tempo,index);
        anchor.at+(ms-anchor.base)/m.value
    })
})}
#[no_mangle] pub extern "C" fn position(time:f64)->f64 {state!(e,clock(&e.speed,time-e.offset))}
// Guide positions follow the same BPM and scroll conversions as notes.
#[no_mangle] pub extern "C" fn chart_position_at_beat(beat:f64)->f64 {
    state!(e,clock(&e.speed,clock(&e.tempo,beat)))
}
#[no_mangle] pub extern "C" fn note_time(i:usize)->f64 {state!(e,e.notes[i].time)}
#[no_mangle] pub extern "C" fn note_z(i:usize)->f64 {state!(e,e.notes[i].z)}
#[no_mangle] pub extern "C" fn note_state(i:usize)->u8 {state!(e,e.notes[i].state)}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chart_clocks_anchor_at_zero_even_with_a_short_fast_scroll() {
        let mut e=Engine::default();
        e.configure(165.,125.);
        let ms_per_beat=60_000./165.;
        for (at,value) in [(-2.,2.),(-1.,1.),(60.,99_999.),(60.001,0.)] {
            e.speed.push(Marker{at,value,base:0.});
        }
        e.compile();
        let at=|beat|clock(&e.speed,clock(&e.tempo,beat));
        let close=|a:f64,b:f64|assert!((a-b).abs()<1e-8,"{a} != {b}");
        close(at(-3.),-4.*ms_per_beat);
        close(at(-1.5),-2.*ms_per_beat);
        close(at(0.),0.);
        close(at(1.),ms_per_beat);
        let fast_end=60.*ms_per_beat+(60.001*ms_per_beat-60.*ms_per_beat)*99_999.;
        close(at(60.001),fast_end);
        close(at(61.),fast_end);
    }

    #[test]
    fn offset_records_regular_far_and_manual_head_but_not_hold_end_miss_or_repeat() {
        let mut e=Engine::default();
        e.configure(120.,140.);
        for (beat,lane) in [(1.,1.),(2.,2.),(3.,3.),(4.,3.),(5.,3.),(6.,4.)] {
            e.notes.push(Note{beat,time:0.,z:0.,lane,width:1.,head:false,state:0,handled:false});
        }
        e.pairs.extend([(2,3),(3,4)]);e.compile();
        assert!(e.offset_average.delta().is_nan());
        e.judge_frame(560.,1,1); // authored 640: MS +80, regular EARLY FAR
        e.judge_frame(561.,1,1); // another press on the handled row
        e.judge_frame(1230.,2,2); // authored 1140: MS -90, regular LATE FAR
        e.judge_frame(1680.,4,4); // authored 1640: MS -40, held head
        for ms in (1700..=2800).step_by(20) { e.judge_frame(f64::from(ms),4,0); }
        e.judge_frame(3400.,0,0);
        assert_eq!((e.just,e.far,e.miss),(3,2,1));
        assert_eq!(e.offset_average.len(),3);
        assert_eq!(e.offset_average.delta(),17.);
        e.reset();
        e.judge_frame(900.,0,0);
        assert!(e.offset_average.delta().is_nan());
        assert_eq!(e.offset_average.len(),0);
    }

    #[test] fn tempo_stop_reverse_and_offset() {
        configure(120.,135.);tempo(4.,240.);speed(2.,0.);speed(4.,-1.);
        note(5.,1.,1.);compile();
        assert!((note_time(0)-2385.).abs()<1e-8);
        assert!((position(2135.)-position(1135.)).abs()<1e-8);
        assert!((position(2385.)-position(2135.)+250.).abs()<1e-8);
    }
    #[test] fn authored_large_scroll_retains_signed_clock_delta() {
        let mut engine = Engine::default();
        engine.configure(120., 0.);
        engine.speed.extend([
            Marker{at:2.,value:999_999_999_999.,base:0.},
            Marker{at:3.,value:-999_999.,base:0.},
        ]);
        engine.compile();
        assert_eq!(clock(&engine.speed, 1002.)-clock(&engine.speed, 1000.), 1_999_999_999_998.);
        assert_eq!(clock(&engine.speed, 1502.)-clock(&engine.speed, 1500.), -1_999_998.);
    }
    #[test] fn key_timing_wrong_lane_and_restart() {
        configure(120.,0.);
        note(2.,1.,1.);note(3.,2.,1.);note(4.,3.,1.);compile();
        press(1,1000.);assert_eq!(stat(0),0);
        press(0,1066.);press(1,1410.);tick(2134.,0);
        assert_eq!((stat(0),stat(1),stat(2),stat(4)),(1,1,1,2));
        reset();assert_eq!((stat(0),stat(2),note_state(2)),(0,0,0));
    }
    #[test] fn overlap_uses_width_as_in_original_notes_and_link_heads() {
        // Scratch main p% / p( call @CALC.range.isOver (p!, @/, a,@).
        // Exact contact is not positive overlap; a wide/fractional note may
        // be hit from the neighboring lane even if its center isn't there.
        for head in [false,true] {
            for (lane,width,key,valid) in [
                (1.,1.,1,true),(1.,1.,2,false),(1.,1.4,2,true),
                (1.5,0.,1,true),(1.5,0.,2,true),(1.,1.4,3,false),
                (3.,1.,4,false),(3.,1.4,4,true),
            ] {
                let mut e=Engine::default();
                e.configure(120.,0.);
                e.notes.push(Note{beat:2.,time:0.,z:0.,lane,width,head,state:0,handled:false});
                e.compile();
                let bit=1<<(key-1);
                e.judge_frame(1000.,bit,bit);
                assert_eq!(e.just, u32::from(valid),"head={head} lane={lane} width={width} key={key}");
            }
        }
    }
    #[test] fn nodenote_hit_width_reproduces_the_inclusive_lane_boundary() {
        // NODENOTE judges a tap by |x - laneCenter| <= 0.75 + 1e-6. A note
        // at x=0.75 (lane 3.25) sits exactly on the boundary of lane 4's
        // region: the original hits it from key 4, the plain 0.5 width
        // (strict < 0.74999) does not, and the compensated 0.500022 does.
        for (width,valid) in [(0.5,false),(0.500022,true)] {
            let mut e=Engine::default();
            e.configure(120.,0.);
            e.notes.push(Note{beat:2.,time:0.,z:0.,lane:3.25,width,head:false,state:0,handled:false});
            e.compile();
            e.judge_frame(1000.,8,8);
            assert_eq!(e.just,u32::from(valid),"width={width}");
            assert_eq!(e.miss,0,"no judgement yet width={width}");
        }
    }
    #[test] fn nodenote_lenient_span_relaxes_pure_taps_on_the_overlapped_lane() {
        // Diagonal lenient long, lane 1.5 -> 2.5 over 900-1100ms; pure tap
        // at beat 2 (1000ms) lane 2. At +90ms the normal grade is FAR.
        let setup=|span:bool|{
            let mut e=Engine::default();
            e.configure(120.,0.);
            e.notes.push(Note{beat:2.,time:0.,z:0.,lane:2.,width:0.500022,head:false,state:0,handled:false});
            if span {e.lenient_spans.push((900.,1100.,1.5,2.5));}
            e.compile();e
        };
        let mut e=setup(true);
        e.press(1,1090.);
        assert_eq!((e.just,e.far,e.miss),(1,0,0),"lenient +90ms is JUST");
        assert_eq!(e.judgments[0].3,0.,"lenient JUST records no timing error");
        let mut e=setup(false);
        e.press(1,1090.);
        assert_eq!((e.just,e.far,e.miss),(0,1,0),"plain +90ms is FAR");
        // A relaxed tap outside +/-100ms is not swept in: no judgement on
        // the press, the note times out later instead of scoring a MISS.
        let mut e=setup(true);
        e.press(1,1120.);
        assert_eq!(e.judgments.len(),0,"lenient +120ms judges nothing on press");
        e.judge_frame(1200.,0,0);
        assert_eq!((e.just,e.miss),(0,1),"lenient +120ms times out as MISS");
        let mut e=setup(false);
        e.press(1,1120.);
        assert_eq!((e.just,e.miss),(0,1),"plain +120ms is an immediate MISS");
        // The span only relaxes the lane its band overlaps at press time.
        let mut e=Engine::default();
        e.configure(120.,0.);
        e.notes.push(Note{beat:2.,time:0.,z:0.,lane:4.,width:0.500022,head:false,state:0,handled:false});
        e.lenient_spans.push((900.,1100.,1.5,2.5));
        e.compile();
        e.press(3,1090.);
        assert_eq!((e.just,e.far),(0,1),"lane 4 is outside the band");
        // The span expires 100ms after its end.
        let mut e=setup(true);
        e.lenient_spans[0].1=900.;
        e.press(1,1090.);
        assert_eq!((e.just,e.far),(0,1),"span ended at 900ms + 100ms grace");
    }
    #[test] fn nodenote_lenient_span_same_beat_and_heads() {
        // Same-beat span (t0 == t1) covers its full x range for +/-100ms.
        let mut e=Engine::default();
        e.configure(120.,0.);
        e.notes.push(Note{beat:2.,time:0.,z:0.,lane:2.,width:0.500022,head:false,state:0,handled:false});
        e.lenient_spans.push((1000.,1000.,1.,3.));
        e.compile();
        e.press(1,1090.);
        assert_eq!((e.just,e.far),(1,0),"same-beat span relaxes the tap");
        // A link head never takes the relaxed grade: a +120ms head press
        // is an immediate MISS, not a skipped tap.
        let mut e=Engine::default();
        e.configure(120.,0.);
        e.notes.push(Note{beat:2.,time:0.,z:0.,lane:2.,width:0.500022,head:false,state:0,handled:false});
        e.notes.push(Note{beat:3.,time:0.,z:0.,lane:2.,width:0.500022,head:false,state:0,handled:false});
        e.pairs.push((0,1));
        e.lenient_spans.push((900.,1100.,1.5,2.5));
        e.compile();
        e.press(1,1120.);
        // The head scores its own MISS and its link's target MISS at once.
        assert_eq!((e.just,e.miss),(0,2),"head +120ms is an immediate MISS");
        assert_eq!(e.judgments.len(),2,"head MISS is judged on the press, not skipped");
    }
    #[test] fn active_render_links_follow_hold_release_and_reset() {
        configure(120.,0.);
        note(2.,1.,1.);note(12.,1.,1.);link(0,1);compile();
        assert_eq!(active_link_count(),0);
        judge_frame(1000.,1,1);
        tick(2100.,1);
        assert_eq!((active_link_count(),active_link_index(0)),(1,0));
        tick(2200.,0);
        assert_eq!(active_link_count(),1);
        tick(2430.,0);
        assert_eq!(active_link_count(),0);
        assert!(link_done(0));
        reset();
        assert_eq!(active_link_count(),0);
    }
    #[test] fn linking_across_lanes_and_lost_contact() {
        configure(120.,0.);
        note(2.,1.,1.);note(4.,4.,1.);link(0,1);compile();press(0,1000.);
        for i in 0..=20 { tick(1000.+50.*i as f64,1<<(3*i/20)); }
        assert_eq!(stat(0),2);
        reset();press(0,1000.);tick(1400.,0);tick(2000.,8);tick(2200.,8);
        assert_eq!((stat(0), stat(2)),(1,1));
    }

    #[test] fn judgment_errors_keep_signed_press_error_and_zero_for_held_links() {
        let mut e=Engine::default();
        e.configure(120.,100.);
        // Times: beat 1 = 600, beat 2 = 1100, beat 3 = 1600; beats 2-3 form a link.
        for (beat,lane) in [(1.,1.),(2.,2.),(3.,2.)] {
            e.notes.push(Note{beat,time:0.,z:0.,lane,width:1.,head:false,state:0,handled:false});
        }
        e.pairs.push((1,2));e.compile();
        e.judge_frame(630.,1,1); // head +30 ms late: signed error 30, kind JUST
        assert_eq!(e.judgments.len(),1);
        assert_eq!((e.judgments[0].1,e.judgments[0].3),(1,30.));
        e.judge_frame(1100.,2,2); // linked head exactly on time
        assert_eq!((e.judgments[0].0,e.judgments[0].1,e.judgments[0].3),(1,1,0.));
        e.judge_frame(1595.,2,0); // held link completes 5 ms before target time
        assert_eq!(e.judgments.len(),1);
        assert_eq!((e.judgments[0].0,e.judgments[0].1,e.judgments[0].3),(2,1,0.));
        e.reset();
        e.judge_frame(1700.,0,0); // target missed when unheld
        let last=e.judgments.last().copied().unwrap();
        assert_eq!((last.0,last.1),(2,4));
    }

    #[test] fn judgment_source_separates_taps_from_long_completion_and_target_misses() {
        let mut e=Engine::default();
        e.configure(120.,0.);
        // beat 1 tap (lane 1); beat 2 link head -> beat 3 target (lane 2).
        for (beat,lane) in [(1.,1.),(2.,2.),(3.,2.)] {
            e.notes.push(Note{beat,time:0.,z:0.,lane,width:1.,head:false,state:0,handled:false});
        }
        e.pairs.push((1,2));e.compile();
        e.judge_frame(500.,1,1); // tap press
        assert_eq!((e.judgments[0].1,e.judgments[0].4),(1,1));
        e.judge_frame(1000.,2,2); // link head press
        assert_eq!((e.judgments[0].0,e.judgments[0].1,e.judgments[0].4),(1,1,1));
        e.judge_frame(1495.,2,0); // held link completion is not a timing-bar press
        assert_eq!((e.judgments[0].0,e.judgments[0].1,e.judgments[0].4),(2,1,2));
        e.reset();
        e.judge_frame(1700.,0,0); // beat 1 timeout miss (source 4), link target miss (source 3)
        let sources=Vec::from([(e.judgments[0].0,e.judgments[0].4),(e.judgments[1].0,e.judgments[1].4),(e.judgments[2].0,e.judgments[2].4)]);
        assert_eq!(e.judgments.len(),3);
        assert!(sources.contains(&(0,4)));
        assert!(sources.iter().any(|&(note,source)|note==1&&source==4));
        assert!(sources.iter().any(|&(note,source)|note==2&&source==3));
    }

    #[test]
    fn projected_touch_uses_exact_note_even_with_a_same_lane_same_time_chord() {
        let mut e=Engine::default();
        e.configure(120.,0.);
        for lane in [1.,1.,2.] {
            e.notes.push(Note{beat:2.,time:0.,z:0.,lane,width:1.,head:false,state:0,handled:false});
        }
        e.compile();
        assert!(e.touch_candidate(1));
        e.touch_notes.extend([1,1]); // duplicates do not double-score the same note
        e.judge_touch_frame(1000.,2,2); // independently use the keyboard on lane 2
        assert_eq!(e.notes.iter().map(|n|n.state).collect::<Vec<_>>(),vec![0,1,1]);
        assert!(!e.touch_candidate(1));
        e.judge_touch_frame(1001.,0,0);
        assert_eq!(e.just,2);
        e.judge_frame(1140.,0,0);
        assert_eq!((e.just,e.miss),(2,1));
    }

    #[test]
    fn direct_long_requires_exact_coverage_after_the_head_even_before_legacy_grace_expires() {
        let mut e=Engine::default();
        e.configure(120.,0.);
        for (beat,lane) in [(2.,1.),(2.15,2.),(3.,1.),(3.15,2.)] {
            e.notes.push(Note{beat,time:0.,z:0.,lane,width:1.,head:false,state:0,handled:false});
        }
        e.pairs.extend([(0,1),(2,3)]);e.compile();
        e.touch_notes.push(0);e.judge_touch_frame(1000.,0,0);
        assert!(matches!(e.progress[0],Progress::Active(_)));
        e.touch_links.push(1);e.judge_touch_frame(1020.,1,0);
        assert_eq!((e.just,e.miss),(1,1),"neither another exact edge nor a lane mask holds a direct link");
        e.judge_frame(1500.,1,1);
        e.judge_frame(1520.,0,0);
        e.judge_frame(1575.,0,0);
        assert_eq!((e.just,e.miss),(3,1),"legacy lane/keyboard links retain the original grace and completion");
    }

    fn held_chain() -> Engine {
        let mut e=Engine::default();
        e.configure(120.,0.);
        for beat in [1.,2.,3.,4.] {
            e.notes.push(Note{beat,time:0.,z:0.,lane:1.,width:1.,head:false,state:0,handled:false});
        }
        e.pairs.extend([(0,1),(1,2),(2,3)]);
        e.compile();
        e
    }

    #[test] fn held_link_success_counts_but_only_manual_taps_show_a_success_glyph() {
        let mut e=held_chain();
        e.judge_frame(490.,1,0); // held without a new press is not a new head
        assert_eq!(e.just,0);
        e.judge_frame(500.,1,1);
        assert_eq!(e.feedback.iter().map(|f|f.kind).collect::<Vec<_>>(),vec![1]);
        for ms in (520..=2000).step_by(20) {
            e.judge_frame(f64::from(ms),1,0);
            assert!(e.feedback.is_empty(),"held success popup at {ms}ms");
        }
        assert_eq!((e.just,e.far,e.miss,e.combo),(4,0,0,4));
        assert_eq!(e.judgments[0].4,2);
    }

    #[test] fn a_broken_link_retains_miss_and_a_held_joint_restarts_without_a_press() {
        let mut e=held_chain();
        e.judge_frame(500.,1,1);
        let mut miss_popup=false;
        for ms in (520..=780).step_by(20) {
            e.judge_frame(f64::from(ms),0,0);
            miss_popup|=e.feedback.iter().any(|f|f.kind==4);
        }
        assert!(miss_popup);
        assert_eq!((e.miss,e.combo),(1,0));
        for ms in (800..=2000).step_by(20) {
            e.judge_frame(f64::from(ms),1,0);
        }
        assert_eq!((e.just,e.far,e.miss,e.combo),(3,0,1,2));
        assert_eq!(e.judgments[0].4,2);
    }

    #[test] fn exact_tap_scores_a_held_link_joint_early_and_only_once() {
        let mut e=held_chain();
        e.judge_frame(500.,1,1); // head hit by lane key; link 0 active
        for ms in (520..=880).step_by(20) { e.judge_frame(f64::from(ms),1,0); }
        assert_eq!(e.notes[1].state,0);
        e.touch_notes.extend([1,1]); // duplicate exact ids still score once
        e.judge_touch_frame(900.,0,0); // joint time 1000, 100 ms early
        assert_eq!(e.notes[1].state,1);
        assert_eq!((e.just,e.far,e.miss),(2,0,0));
        assert_eq!(e.judgments.len(),1);
        assert_eq!((e.judgments[0].1,e.judgments[0].4),(1,1));
        assert!(e.progress[0]==Progress::Done);
        // Hold the restarted link to the end of the chain by exact coverage.
        // The completing edge must still be covered in its own finish frame.
        for ms in (920..=2000).step_by(20) {
            if ms<=1500 {e.touch_links.push(1);} else {e.touch_links.push(2);}
            e.judge_touch_frame(f64::from(ms),0,0);
        }
        assert_eq!((e.just,e.far,e.miss),(4,0,0));
    }

    #[test] fn tap_hold_chain_completes_relays_after_the_finger_lifts() {
        // A mid-link tap claims the head AND its relays (JS hands the whole
        // chain to the engine as one exact tap). The head scores by the tap
        // and the relays complete JUST at their times with no finger down:
        // the tap holds the whole stroke, the way holding all keys does in
        // 4-key play.
        let mut e=held_chain();
        e.touch_notes.extend([0,1,2,3]);
        e.judge_touch_frame(500.,0,0); // head time, tap claims the chain
        assert_eq!((e.just,e.far,e.miss),(1,0,0));
        assert_eq!(e.judgments.len(),1);
        assert_eq!((e.judgments[0].0,e.judgments[0].1,e.judgments[0].4),(0,1,1),"head scores JUST by the tap");
        // Judgements hold only the current frame (judge_inputs clears them
        // each frame), so collect the relay completions as they happen.
        let mut relay_judgments=Vec::new();
        for ms in (520..=2000).step_by(20) {
            e.judge_touch_frame(f64::from(ms),0,0);
            if ms==1000||ms==1500||ms==2000 { relay_judgments.extend(e.judgments.iter().copied()); }
        }
        assert_eq!((e.just,e.far,e.miss),(4,0,0));
        assert_eq!(e.combo,4);
        assert_eq!(relay_judgments.len(),3);
        assert!(relay_judgments.iter().all(|j|j.1==1&&j.4==2),"relays complete JUST by the tap-hold, source 2");
        assert_eq!(relay_judgments.iter().map(|j|j.0).collect::<Vec<_>>(),vec![1,2,3]);
    }

    #[test] fn tap_without_relays_still_breaks_the_link() {
        // Guard: a tap that claims only the head (no relays listed) keeps
        // the old hold semantics — the link breaks when the finger lifts
        // and the relays MISS. Only a chain claim holds the stroke.
        let mut e=held_chain();
        e.touch_notes.push(0);
        e.judge_touch_frame(500.,0,0);
        assert_eq!((e.just,e.far,e.miss),(1,0,0));
        for ms in (520..=2000).step_by(20) { e.judge_touch_frame(f64::from(ms),0,0); }
        assert_eq!((e.just,e.far,e.miss),(1,0,3));
    }

    #[test] fn exact_tap_restarts_after_a_missed_head_without_rescoring() {
        let mut e=held_chain();
        for ms in (0..=880).step_by(20) { e.judge_frame(f64::from(ms),0,0); }
        // Head missed, and the joint already carries that MISS (source 3).
        assert_eq!((e.just,e.far,e.miss),(0,0,2));
        assert_eq!(e.notes[1].state,0);
        e.touch_notes.push(1);
        e.judge_touch_frame(900.,0,0); // 100 ms early restart tap
        assert_eq!(e.notes[1].state,1);
        assert_eq!((e.just,e.far,e.miss),(0,0,2));
        assert!(e.judgments.is_empty(),"a restart tap adds no judgement");
        for ms in (920..=2000).step_by(20) {
            if ms<=1500 {e.touch_links.push(1);} else {e.touch_links.push(2);}
            e.judge_touch_frame(f64::from(ms),0,0);
        }
        assert_eq!((e.just,e.far,e.miss),(2,0,2));
    }

    #[test] fn exact_tap_scores_a_reverse_link_target_before_its_head() {
        let mut e=Engine::default();
        e.configure(120.,0.);
        // A beat 4 -> B beat 3 -> C beat 5: B is the joint, earlier than A.
        for (beat,lane) in [(4.,2.),(3.,2.),(5.,2.)] {
            e.notes.push(Note{beat,time:0.,z:0.,lane,width:1.,head:false,state:0,handled:false});
        }
        e.pairs.extend([(0,1),(1,2)]);e.compile();
        assert!(e.touch_candidate(1));
        e.touch_notes.push(1);
        e.judge_touch_frame(1467.,0,0); // B time 1500, 33 ms early
        assert_eq!(e.notes[1].state,1);
        assert_eq!((e.just,e.far,e.miss),(1,0,0));
        assert_eq!(e.judgments.len(),1);
        assert!(e.progress[0]==Progress::Done);
        assert_eq!(e.notes[0].state,0,"the later head stays playable");
        // Hit A on its own time while covering the B->C link the tap started.
        for ms in (1480..=2500).step_by(20) {
            if ms==2000 {e.touch_notes.push(0);}
            e.touch_links.push(1);
            e.judge_touch_frame(f64::from(ms),0,0);
        }
        assert_eq!((e.just,e.far,e.miss),(3,0,0));
    }

    #[test] fn lane_hold_still_waits_for_the_half_frame_window_on_a_joint() {
        let mut e=held_chain();
        e.judge_frame(500.,1,1);
        for ms in (520..=900).step_by(20) { e.judge_frame(f64::from(ms),1,0); }
        assert_eq!(e.notes[1].state,0,"a held lane must not pick the joint up 100 ms early");
        assert_eq!((e.just,e.far,e.miss),(1,0,0));
        for ms in (920..=1000).step_by(20) { e.judge_frame(f64::from(ms),1,0); }
        assert_eq!(e.notes[1].state,1);
        assert_eq!((e.just,e.far,e.miss),(2,0,0));
    }

    #[test] fn skip_before_passes_notes_without_judgement_and_detaches_crossing_links() {
        let mut e=Engine::default();
        e.configure(120.,100.);
        // beat1=600, beat2=1100, beat3=1600, beat4=2100, beat5=2600; link 1->2 crosses a 1200 ms skip.
        for (beat,lane) in [(1.,1.),(2.,2.),(3.,2.),(4.,3.),(5.,4.)] {
            e.notes.push(Note{beat,time:0.,z:0.,lane,width:1.,head:false,state:0,handled:false});
        }
        e.pairs.push((1,2));e.compile();
        assert_eq!(e.skip_before(1200.),2);
        assert_eq!((e.notes[0].state,e.notes[1].state),(5,5));
        assert_eq!((e.notes[0].handled,e.notes[1].handled),(true,true));
        assert!(e.detached[2]);
        assert_eq!(e.incoming_open[2],0);
        assert!(e.progress[0]==Progress::Done);
        // The skipped notes never create MISS or combo breaks; later notes stay clean.
        e.judge_frame(1250.,0,0);
        assert_eq!((e.just,e.far,e.miss,e.combo,e.best),(0,0,0,0,0));
        assert_eq!(e.judgments.len(),0);
        assert!(e.offset_average.delta().is_nan());
        // The detached target is a normal pressable note (not a held joint).
        e.judge_frame(1600.,2,2);
        assert_eq!((e.just,e.far,e.miss),(1,0,0));
        // A later skipped-independent note still judges normally.
        e.judge_frame(2100.,4,4);
        assert_eq!(e.just,2);
        // reset restores every link/state so a later rewind can skip elsewhere.
        e.reset();
        assert_eq!(e.skip_before(0.),0);
        e.judge_frame(560.,1,1);
        assert_eq!((e.just,e.miss),(1,0));
        // A detached target that times out is scored as a normal MISS.
        e.reset();
        assert_eq!(e.skip_before(1200.),2);
        e.judge_frame(2300.,0,0);
        assert!(e.miss>=1);
        assert!(e.judgments.iter().any(|&(note,kind,_,_,_)|note==2&&kind==4));
    }

    #[test] fn beat_time_maps_tempo_markers_backwards_for_the_lead_in() {
        configure(120.,135.);tempo(-2.,60.);tempo(2.,240.);compile();
        assert_eq!(miss_window_ms(),133.);
        assert_eq!(beat_time(0.),135.);
        assert_eq!(beat_time(-2.),135.-2000.);
        assert_eq!(beat_time(-4.),135.-3000.);
        assert_eq!(beat_time(2.),135.+2000.);
    }
}
