import os
from PIL import Image, ImageDraw

BG_COLOR = (11, 11, 12, 255)  # #0B0B0C
ICON_SRC = "public/images/icon-512.png"
RES_DIR = "android/app/src/main/res"

MIPMAP_DENSITIES = {
    "mipmap-mdpi": (48, 108),
    "mipmap-hdpi": (72, 162),
    "mipmap-xhdpi": (96, 216),
    "mipmap-xxhdpi": (144, 324),
    "mipmap-xxxhdpi": (192, 432),
}

SPLASH_SIZES = {
    "drawable/splash.png": (480, 320),
    "drawable-land-mdpi/splash.png": (480, 320),
    "drawable-land-hdpi/splash.png": (800, 480),
    "drawable-land-xhdpi/splash.png": (1280, 720),
    "drawable-land-xxhdpi/splash.png": (1600, 960),
    "drawable-land-xxxhdpi/splash.png": (1920, 1280),
    "drawable-port-mdpi/splash.png": (320, 480),
    "drawable-port-hdpi/splash.png": (480, 800),
    "drawable-port-xhdpi/splash.png": (720, 1280),
    "drawable-port-xxhdpi/splash.png": (960, 1600),
    "drawable-port-xxxhdpi/splash.png": (1280, 1920),
}


def make_centered_icon(logo: Image.Image, canvas_size: int, logo_ratio: float) -> Image.Image:
    canvas = Image.new("RGBA", (canvas_size, canvas_size), BG_COLOR)
    target_w = max(16, int(round(canvas_size * logo_ratio)))
    resized = logo.resize((target_w, target_w), Image.Resampling.LANCZOS)
    offset = ((canvas_size - target_w) // 2, (canvas_size - target_w) // 2)
    canvas.alpha_composite(resized, offset)
    return canvas


def normalize_logo_bg(src_path: str) -> Image.Image:
    """Replace near-black outer background pixels subtly with exact #0B0B0C so blending is seamless."""
    img = Image.open(src_path).convert("RGBA")
    px = img.load()
    w, h = img.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if r < 24 and g < 24 and b < 24:
                px[x, y] = (11, 11, 12, a)
    return img


def generate_android_icons_and_splashes():
    logo = normalize_logo_bg(ICON_SRC)

    for folder, (legacy_sz, fg_sz) in MIPMAP_DENSITIES.items():
        out_dir = os.path.join(RES_DIR, folder)
        os.makedirs(out_dir, exist_ok=True)

        # Legacy square launcher icon
        square = make_centered_icon(logo, legacy_sz, 0.92).convert("RGB")
        square.save(os.path.join(out_dir, "ic_launcher.png"), optimize=True)

        # Legacy round launcher icon with clean alpha circular mask
        round_base = make_centered_icon(logo, legacy_sz, 0.92)
        mask = Image.new("L", (legacy_sz, legacy_sz), 0)
        draw = ImageDraw.Draw(mask)
        draw.ellipse((0, 0, legacy_sz - 1, legacy_sz - 1), fill=255)
        round_out = Image.new("RGBA", (legacy_sz, legacy_sz), (0, 0, 0, 0))
        round_out.paste(round_base, (0, 0), mask)
        round_out.save(os.path.join(out_dir, "ic_launcher_round.png"), optimize=True)

        # Adaptive foreground (centered inside 66% safe zone)
        fg = make_centered_icon(logo, fg_sz, 0.64)
        fg.save(os.path.join(out_dir, "ic_launcher_foreground.png"), optimize=True)

    for rel_path, (w, h) in SPLASH_SIZES.items():
        out_path = os.path.join(RES_DIR, rel_path)
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        splash = Image.new("RGBA", (w, h), BG_COLOR)
        logo_sz = max(72, int(round(min(w, h) * 0.28)))
        resized = logo.resize((logo_sz, logo_sz), Image.Resampling.LANCZOS)
        splash.alpha_composite(resized, ((w - logo_sz) // 2, (h - logo_sz) // 2))
        splash.convert("RGB").save(out_path, optimize=True)

    print("Generated all Android mipmap icons and dark #0B0B0C splash PNGs.")


def compress_oversized_pngs_to_webp():
    targets = [
        ("public/images/lifestyle-thali-scan.png", "public/images/lifestyle-thali-scan.webp"),
        ("public/images/lifestyle-workout.png", "public/images/lifestyle-workout.webp"),
        ("public/images/lifestyle-hydration.png", "public/images/lifestyle-hydration.webp"),
    ]
    for src, dst in targets:
        if not os.path.exists(src):
            print(f"Skipping missing {src}")
            continue
        img = Image.open(src).convert("RGB")
        # Cap width at 1200px while preserving aspect ratio for crisp fast mobile/desktop cards
        if img.width > 1200:
            new_h = int(round(img.height * (1200 / img.width)))
            img = img.resize((1200, new_h), Image.Resampling.LANCZOS)
        quality = 82
        while quality >= 50:
            img.save(dst, "WEBP", quality=quality, method=6)
            kb = os.path.getsize(dst) / 1024
            if kb < 250 or quality <= 55:
                print(f"Converted {src} -> {dst} ({kb:.1f} KB at q={quality})")
                break
            quality -= 8
        os.remove(src)


if __name__ == "__main__":
    generate_android_icons_and_splashes()
    compress_oversized_pngs_to_webp()
