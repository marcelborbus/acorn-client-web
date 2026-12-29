/// Exact port of `AcornKit/Coding.swift` (`RFC3339`) using Howard Hinnant's civil calendar math.
pub fn parse_rfc3339_ms(input: &str) -> Option<i64> {
    let b = input.as_bytes();
    if b.len() < 20
        || b[4] != b'-'
        || b[7] != b'-'
        || (b[10] != b'T' && b[10] != b't')
        || b[13] != b':'
        || b[16] != b':'
    {
        return None;
    }

    let y = parse_digits(b, 0, 4)?;
    let m = parse_digits(b, 5, 7)?;
    let d = parse_digits(b, 8, 10)?;
    let h = parse_digits(b, 11, 13)?;
    let min = parse_digits(b, 14, 16)?;
    let sec = parse_digits(b, 17, 19)?;

    if !(1600..=9999).contains(&y)
        || !(1..=12).contains(&m)
        || !(1..=31).contains(&d)
        || h >= 24
        || min >= 60
        || sec >= 60
    {
        return None;
    }

    let day = days_from_civil(y, m, d);
    // Reject impossible dates like 2026-02-29 or 2026-04-31.
    if civil_from_days(day) != (y, m, d) {
        return None;
    }

    let mut i = 19;
    let mut fraction = 0.0f64;
    if i < b.len() && b[i] == b'.' {
        let mut digits = 0.0f64;
        let mut scale = 1.0f64;
        i += 1;
        while i < b.len() && b[i].is_ascii_digit() {
            if scale < 1e15 {
                digits = digits * 10.0 + (b[i] - b'0') as f64;
                scale *= 10.0;
            }
            i += 1;
        }
        if scale <= 1.0 {
            return None;
        }
        fraction = digits / scale;
    }

    if i >= b.len() {
        return None;
    }

    let offset_secs: i64 = if b[i] == b'Z' || b[i] == b'z' {
        if i + 1 != b.len() {
            return None;
        }
        0
    } else {
        if i + 6 != b.len() || b[i + 3] != b':' || (b[i] != b'+' && b[i] != b'-') {
            return None;
        }
        let oh = parse_digits(b, i + 1, i + 3)?;
        let om = parse_digits(b, i + 4, i + 6)?;
        if oh >= 24 || om >= 60 {
            return None;
        }
        let sign = if b[i] == b'-' { -1 } else { 1 };
        (oh * 3600 + om * 60) * sign
    };

    let whole_secs = day * 86_400 + h * 3600 + min * 60 + sec - offset_secs;
    let frac_ms = (fraction * 1000.0).round() as i64;
    Some(whole_secs * 1000 + frac_ms)
}

/// Formats UTC epoch milliseconds as `"YYYY-MM-DDTHH:MM:SS.mmmZ"`.
pub fn format_rfc3339_ms(ms: i64) -> String {
    let day = ms.div_euclid(86_400_000);
    let rest = ms.rem_euclid(86_400_000);
    let (y, m, d) = civil_from_days(day);
    let h = rest / 3_600_000;
    let min = (rest / 60_000) % 60;
    let sec = (rest / 1000) % 60;
    let milli = rest % 1000;
    format!("{y:04}-{m:02}-{d:02}T{h:02}:{min:02}:{sec:02}.{milli:03}Z")
}

fn parse_digits(bytes: &[u8], start: usize, end: usize) -> Option<i64> {
    let mut n = 0i64;
    for &c in &bytes[start..end] {
        if !c.is_ascii_digit() {
            return None;
        }
        n = n * 10 + (c - b'0') as i64;
    }
    Some(n)
}

/// Days since Unix epoch (1970-01-01). Howard Hinnant's algorithm.
pub fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let year = y - era * 400;
    let mp = m + if m > 2 { -3 } else { 9 };
    let day_of_year = (153 * mp + 2) / 5 + d - 1;
    era * 146_097 + year * 365 + year / 4 - year / 100 + day_of_year - 719_468
}

/// Inverse of `days_from_civil`.
pub fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let day = z - era * 146_097;
    let year = (day - day / 1460 + day / 36_524 - day / 146_096) / 365;
    let day_of_year = day - (365 * year + year / 4 - year / 100);
    let mp = (5 * day_of_year + 2) / 153;
    let d = day_of_year - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    let y = year + era * 400 + if m <= 2 { 1 } else { 0 };
    (y, m, d)
}
