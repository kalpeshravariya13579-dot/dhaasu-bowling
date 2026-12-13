"""Tileable lane-wood textures (numpy).  Image rows run DOWN the lane (v), columns ACROSS
(39 boards).  Everything is periodic along v so the strips can repeat with no seam."""
import numpy as np, cv2, math

rng = np.random.default_rng(7)


def pnoise(h, w, lv, lu, seed):
    """Periodic gaussian-filtered noise, correlation length lv rows x lu cols."""
    r = np.random.default_rng(seed).standard_normal((h, w))
    F = np.fft.fft2(r)
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.fftfreq(w)[None, :]
    G = np.exp(-((fy * lv) ** 2 + (fx * lu) ** 2) * 2 * math.pi ** 2)
    n = np.real(np.fft.ifft2(F * G))
    return (n - n.mean()) / (n.std() + 1e-9)


def board_edges(W, n=39):
    return np.linspace(0, W, n + 1)


def wood(H, W, kind, seed, joints=None):
    """kind: 'maple' | 'pine' | 'deck'.  Returns float RGB in 0..1 (sRGB) and a roughness map."""
    r = np.random.default_rng(seed)
    pal = {
        "maple": ((0.93, 0.80, 0.60), (0.84, 0.66, 0.44), 0.10),
        "pine": ((0.92, 0.72, 0.42), (0.78, 0.50, 0.24), 0.20),
        "deck": ((0.95, 0.85, 0.68), (0.86, 0.72, 0.52), 0.08),
        "mahogany": ((0.36, 0.08, 0.07), (0.20, 0.035, 0.035), 0.18),
    }[kind]
    light, dark, grain_k = np.array(pal[0]), np.array(pal[1]), pal[2]
    E = board_edges(W)
    u = np.arange(W)[None, :].repeat(H, 0).astype(np.float32)
    v = np.arange(H)[:, None].repeat(W, 1).astype(np.float32)
    bidx = np.clip(np.searchsorted(E, u[0], side="right") - 1, 0, 38)
    # fine grain: anisotropic noise (long along the lane), warped
    g1 = pnoise(H, W, lv=H / 9, lu=1.3, seed=seed + 1)
    g2 = pnoise(H, W, lv=H / 30, lu=0.7, seed=seed + 2)
    warp = pnoise(H, W, lv=H / 5, lu=W / 60, seed=seed + 3)
    # growth rings as stretched sine bands inside each board
    ring_f = r.uniform(0.25, 0.55, 39)[bidx]
    ring_ph = r.uniform(0, 6.28, 39)[bidx]
    rings = 0.5 + 0.5 * np.sin(u * ring_f + ring_ph + warp * 2.2 + g1 * 0.6)
    rings = rings ** (4 if kind == "pine" else 2)
    tone = r.uniform(0.0, 1.0, 39)[bidx][None, :] * 0.55 + 0.25
    low = pnoise(H, W, lv=H / 3, lu=W / 12, seed=seed + 4) * 0.08
    t = np.clip(tone + low + rings * grain_k * 2.2 + g2 * 0.04 + g1 * 0.035, 0, 1)
    col = light[None, None, :] * (1 - t[..., None]) + dark[None, None, :] * t[..., None]
    # flecks (maple ray-fleck / pine pitch dots)
    fl = pnoise(H, W, lv=6, lu=2, seed=seed + 5)
    col *= (1 - np.clip(fl - 2.6, 0, 1)[..., None] * 0.25)
    # board seams (vertical lines), anti-aliased
    seam = np.zeros(W, np.float32)
    for e in E[1:-1]:
        d = np.abs(np.arange(W) + 0.5 - e)
        seam = np.maximum(seam, np.clip(1.2 - d, 0, 1))
    col *= (1 - 0.45 * seam[None, :, None])
    rough = 0.09 + 0.03 * (g2 * 0.5 + 0.5) + 0.25 * seam[None, :]
    # end-grain joints (staggered short boards in the heads / approach)
    if joints:
        for b in range(39):
            x0, x1 = int(round(E[b])), int(round(E[b + 1]))
            n = joints
            ys = (r.uniform(0, 1) + np.sort(r.uniform(0, 1, n))) * H % H
            for y in ys:
                yi = int(y)
                for dy, k in ((-1, 0.25), (0, 0.5), (1, 0.25)):
                    yy = (yi + dy) % H
                    col[yy, x0:x1] *= 1 - k * 0.8
                # piece-to-piece tone change: shift tone of the next piece slightly
            # per-piece tint
            ys2 = np.sort(ys.astype(int))
            seg_t = r.uniform(-0.05, 0.05, len(ys2) + 1)
            prev = 0
            for k, y in enumerate(list(ys2) + [H]):
                col[prev:y, x0:x1] *= 1 + seg_t[k]
                prev = y
            col[ys2[-1]:, x0:x1] *= (1 + seg_t[0]) / (1 + seg_t[-1])  # wrap: last piece continues the first
    col = np.clip(col, 0, 1)
    return col, np.clip(rough, 0, 1)


def save(path, col, q=88):
    img = (col[..., ::-1] * 255 + 0.5).astype(np.uint8)
    if path.endswith(".jpg"):
        cv2.imwrite(path, img, [cv2.IMWRITE_JPEG_QUALITY, q, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])
    else:
        cv2.imwrite(path, img)


def orm(path, rough, metal=0.0):
    h, w = rough.shape
    img = np.zeros((h, w, 3), np.float32)
    img[..., 0] = 1.0
    img[..., 1] = rough
    img[..., 2] = metal
    save(path, img)


if __name__ == "__main__":
    import sys
    out = sys.argv[1]
    for name, H, kind, seed, joints in (("lane_heads", 2048, "maple", 11, 3), ("lane_pine", 2048, "pine", 23, None),
                                         ("lane_deck", 1024, "deck", 37, None), ("lane_approach", 1024, "maple", 51, 2)):
        col, rough = wood(H, 1024, kind, seed, joints)
        save(f"{out}/{name}.jpg", col, 86)
        rs = cv2.resize(rough, (256, H // 4), interpolation=cv2.INTER_AREA)
        if name == "lane_approach":
            rs = rs * 0 + 0.32 + (rs - 0.09)  # approach: satin, not oiled
        orm(f"{out}/{name}_orm.png", rs)
        print(name, col.shape)
