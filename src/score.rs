/// Original PLAYER score uses one million points per chart with half credit
/// for FAR. Minus mode displays what remains of a perfect score during play.
pub(crate) fn points(just: u32, far: u32, miss: u32, total: u32, minus: bool) -> i64 {
    if total == 0 { return 0; }
    let half_credit = f64::from(far) * 0.5;
    let weight = if minus {
        f64::from(total) - (f64::from(miss) + half_credit)
    } else {
        f64::from(just) + half_credit
    };
    // @STR.numberFormat rounds the magnitude, then reapplies the sign.
    ((weight / f64::from(total)) * 1_000_000.).round() as i64
}

/// Ordered thresholds from the original %PLAYER.rankData.
pub(crate) fn rank_index(points: i64) -> u8 {
    [800_000, 900_000, 940_000, 960_000, 980_000, 990_000, 1_000_000]
        .partition_point(|&min| points >= min) as u8
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rounds_like_original_and_agrees_at_a_complete_chart() {
        assert_eq!(points(0, 0, 0, 0, false), 0);
        assert_eq!(points(2, 1, 1, 4, false), 625_000);
        assert_eq!(points(2, 1, 1, 4, true), 625_000);
        assert_eq!(points(2, 1, 0, 4, true), 875_000);
        assert_eq!(points(2, 1, 0, 3, false), 833_333);
        assert_eq!(points(0, 1, 0, 64, false), 7_813);
        assert_eq!(points(0, 0, 65, 64, true), -15_625);
    }

    #[test]
    fn exact_rank_boundaries_are_inclusive() {
        assert_eq!(rank_index(0), 0);
        for (i, min) in [800_000, 900_000, 940_000, 960_000, 980_000, 990_000, 1_000_000].into_iter().enumerate() {
            assert_eq!(rank_index(min - 1), i as u8);
            assert_eq!(rank_index(min), i as u8 + 1);
        }
    }
}
