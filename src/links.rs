#[derive(Clone, Copy)]
pub(crate) struct Edge {
    pub from: usize,
    pub to: usize,
}

#[derive(Default)]
pub(crate) struct Links {
    pub edges: Vec<Edge>,
    pub incoming: Vec<Vec<usize>>,
    pub outgoing: Vec<Vec<usize>>,
    pub chart_combo: u32,
}

impl Links {
    pub fn build(note_count: usize, pairs: impl IntoIterator<Item = (usize, usize)>) -> Self {
        let mut result = Self {
            incoming: vec![Vec::new(); note_count],
            outgoing: vec![Vec::new(); note_count],
            ..Self::default()
        };
        for (from, to) in pairs {
            if from >= note_count || to >= note_count { continue; }
            let index = result.edges.len();
            result.edges.push(Edge { from, to });
            result.incoming[to].push(index);
            result.outgoing[from].push(index);
        }
        // Scratch adds one for an independent note or one for each reverse link.
        result.chart_combo = result.incoming.iter().map(|parents| parents.len().max(1) as u32).sum();
        result
    }
}

#[derive(Clone, Copy, PartialEq)]
pub(crate) enum Progress {
    Pending,
    Active(f64),
    Done,
}
