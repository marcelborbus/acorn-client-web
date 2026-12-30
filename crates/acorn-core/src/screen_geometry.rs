use serde::{Deserialize, Serialize};

pub const MAX_LONG_EDGE: u32 = 1568;

/// Exact port of `AcornComputer/ScreenGeometry.swift`.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct ScreenGeometry {
    pub origin_x: f64,
    pub origin_y: f64,
    pub width: f64,
    pub height: f64,
    pub backing_scale: f64,
    pub max_long_edge: u32,
}

impl ScreenGeometry {
    pub fn new(origin_x: f64, origin_y: f64, width: f64, height: f64, backing_scale: f64) -> Self {
        Self {
            origin_x,
            origin_y,
            width,
            height,
            backing_scale,
            max_long_edge: MAX_LONG_EDGE,
        }
    }

    pub fn with_max_long_edge(mut self, max_long_edge: u32) -> Self {
        self.max_long_edge = max_long_edge;
        self
    }

    pub fn native_pixel_size(&self) -> (u32, u32) {
        let w = round_positive_to_u32(self.width * self.backing_scale).max(1);
        let h = round_positive_to_u32(self.height * self.backing_scale).max(1);
        (w, h)
    }

    pub fn image_size(&self) -> (u32, u32) {
        let (nw, nh) = self.native_pixel_size();
        let long_edge = nw.max(nh);
        let limit = self.max_long_edge.max(1);
        if long_edge <= limit {
            return (nw.max(1), nh.max(1));
        }
        let f = (limit as f64) / (long_edge as f64);
        let iw = bounded_image_dimension(round_positive_to_u32((nw as f64) * f), nw, limit);
        let ih = bounded_image_dimension(round_positive_to_u32((nh as f64) * f), nh, limit);
        (iw, ih)
    }

    pub fn image_pixels_per_point(&self) -> f64 {
        let (iw, _) = self.image_size();
        if self.width <= 0.0 {
            return 1.0;
        }
        (iw as f64) / self.width
    }

    /// Maps screenshot pixel coordinates (pixel center `+0.5`) to clamped global screen points.
    pub fn screen_point(&self, image_x: f64, image_y: f64) -> (f64, f64) {
        let (iw, ih) = self.image_size();
        let sx = self.width / (iw as f64);
        let sy = self.height / (ih as f64);
        let max_x = (self.origin_x + self.width - 1.0).max(self.origin_x);
        let max_y = (self.origin_y + self.height - 1.0).max(self.origin_y);
        let px = map_axis(image_x, sx, self.origin_x, max_x);
        let py = map_axis(image_y, sy, self.origin_y, max_y);
        (px, py)
    }

    pub fn contains(&self, image_x: f64, image_y: f64) -> bool {
        if !image_x.is_finite() || !image_y.is_finite() {
            return false;
        }
        let (iw, ih) = self.image_size();
        image_x >= -1.0 && image_y >= -1.0 && image_x <= (iw as f64) && image_y <= (ih as f64)
    }
}

#[inline]
fn round_positive_to_u32(x: f64) -> u32 {
    if !x.is_finite() || x <= 0.0 {
        return 0;
    }
    if x >= (u32::MAX as f64) {
        return u32::MAX;
    }
    let floor = x as u32;
    let frac = x - (floor as f64);
    if frac >= 0.5 {
        floor.saturating_add(1)
    } else {
        floor
    }
}

/// Bounds the rounded result using the positive native dimension and image limit.
pub(crate) fn bounded_image_dimension(rounded: u32, native: u32, limit: u32) -> u32 {
    rounded.min(native).min(limit).max(1)
}

pub(crate) fn map_axis(image_point: f64, scale: f64, origin: f64, upper: f64) -> f64 {
    if !image_point.is_finite() {
        return origin;
    }
    clamp_finite(origin + (image_point + 0.5) * scale, origin, upper)
}

#[inline]
pub(crate) fn clamp_finite(v: f64, lo: f64, hi: f64) -> f64 {
    if !v.is_finite() {
        return lo;
    }
    if v < lo {
        lo
    } else if v > hi {
        hi
    } else {
        v
    }
}
