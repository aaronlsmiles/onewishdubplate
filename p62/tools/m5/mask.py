"""Blue masking: widen the blue, then fill each masked pixel from its nearest unmasked neighbour."""
import numpy as np
from scipy.ndimage import distance_transform_edt

from construction.render import is_blue

# Video compression smears colour past a stroke's edge, so the mask is widened by this many pixels.
HALO_PX = 0


def blue_mask(frame, halo):
    blue = is_blue(frame)
    if halo <= 0 or not blue.any():
        return blue
    return distance_transform_edt(~blue) <= halo


def fill(frame, m):
    if not m.any():
        return frame
    if m.all():
        raise ValueError("every pixel is masked; nothing to fill from")
    # The panel's ground is grey, so painting white would add lines; the nearest ground does not.
    idx = distance_transform_edt(m, return_distances=False, return_indices=True)
    return frame[idx[0], idx[1]]


def mask_frame(frame, halo=None):
    return fill(frame, blue_mask(frame, HALO_PX if halo is None else halo))
