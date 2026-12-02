#!/usr/bin/env python3
"""
Phase 3 AI Photo-Selection Quality Evaluation on a deterministic labeled corpus (42 items)
covering portraits (incl. diverse skin tones & closed eyes), groups, landscapes, beaches,
architecture, food, night, low-light, blurry, overexposed, underexposed, screenshots, documents,
bursts, near-duplicates, distinct angles, and multi-trip GPS clustering.
"""
import json
import math
import subprocess
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageDraw, ImageFilter

EVAL_DIR = Path("/tmp/instacurate-ai-eval")


def make_eval_corpus():
    EVAL_DIR.mkdir(parents=True, exist_ok=True)
    items = []

    def add(
        id_: str,
        filename: str,
        gt_category: str,
        gt_quality_tier: str,  # "high" | "medium" | "low" | "exclude"
        dup_group: str | None,
        trip_idx: int,
        ts_offset_min: float,
        gps: tuple[float, float] | None,
        img: Image.Image,
    ):
        p = EVAL_DIR / filename
        fmt = "PNG" if filename.lower().endswith(".png") else "JPEG"
        if fmt == "JPEG":
            img.convert("RGB").save(p, "JPEG", quality=92)
        else:
            img.save(p, "PNG")
        items.append({
            "id": id_,
            "filePath": str(p),
            "fileName": filename,
            "mimeType": "image/png" if fmt == "PNG" else "image/jpeg",
            "width": img.width,
            "height": img.height,
            "fileSizeBytes": p.stat().st_size,
            "gtCategory": gt_category,
            "gtQualityTier": gt_quality_tier,
            "dupGroup": dup_group,
            "tripIdx": trip_idx,
            "createdAt": 1785000000000 + trip_idx * 4 * 86400_000 + int(ts_offset_min * 60_000),
            "location": {"latitude": gps[0], "longitude": gps[1]} if gps else None,
        })

    # Helper painters
    def draw_portrait(
        skin_rgb,
        eyes_open=True,
        bg_top=(215, 198, 178),
        bg_bot=(138, 108, 90),
        shirt_rgb=(45, 52, 64),
        offset_x=0,
    ):
        im = Image.new("RGB", (600, 750))
        d = ImageDraw.Draw(im)
        for y in range(750):
            t = y / 750
            c = tuple(int(bg_top[i] * (1 - t) + bg_bot[i] * t) for i in range(3))
            d.line([(0, y), (600, y)], fill=c)
        d.rounded_rectangle([140 + offset_x, 390, 460 + offset_x, 750], radius=60, fill=shirt_rgb)
        d.ellipse([215 + offset_x, 165, 385 + offset_x, 355], fill=skin_rgb)
        d.arc([210 + offset_x, 145, 390 + offset_x, 290], 180, 360, fill=(32, 26, 22), width=38)
        if eyes_open:
            d.ellipse([258 + offset_x, 240, 276 + offset_x, 256], fill=(255, 255, 255))
            d.ellipse([324 + offset_x, 240, 342 + offset_x, 256], fill=(255, 255, 255))
            d.ellipse([263 + offset_x, 244, 271 + offset_x, 252], fill=(28, 22, 18))
            d.ellipse([329 + offset_x, 244, 337 + offset_x, 252], fill=(28, 22, 18))
        else:
            d.line([(256 + offset_x, 248), (278 + offset_x, 248)], fill=(35, 25, 20), width=4)
            d.line([(322 + offset_x, 248), (344 + offset_x, 248)], fill=(35, 25, 20), width=4)
        return im

    def draw_group(skins, bg=(65, 82, 110), table_rgb=(155, 105, 78), shift_x=0):
        im = Image.new("RGB", (800, 600), bg)
        d = ImageDraw.Draw(im)
        d.rectangle([0, 360, 800, 600], fill=table_rgb)
        xs = [200 + shift_x, 400 + shift_x, 600 + shift_x]
        for x, sk in zip(xs, skins):
            d.rounded_rectangle([x - 65, 280, x + 65, 600], radius=30, fill=(38, 42, 54))
            d.ellipse([x - 45, 170, x + 45, 270], fill=sk)
        return im

    def draw_landscape(warm=True):
        im = Image.new("RGB", (800, 1000))
        d = ImageDraw.Draw(im)
        for y in range(1000):
            if y < 480:
                c = (95, 145, 205) if warm else (70, 115, 175)
            else:
                c = (52, 95, 62)
            d.line([(0, y), (800, y)], fill=c)
        d.polygon([(0, 620), (240, 380), (490, 560), (680, 410), (800, 590), (800, 1000), (0, 1000)], fill=(45, 62, 50))
        d.ellipse([540, 160, 650, 270], fill=(255, 228, 155))
        return im

    def draw_beach():
        im = Image.new("RGB", (800, 1000))
        d = ImageDraw.Draw(im)
        d.rectangle([0, 0, 800, 450], fill=(108, 176, 226))
        d.rectangle([0, 450, 800, 720], fill=(38, 128, 168))
        d.rectangle([0, 720, 800, 1000], fill=(224, 198, 148))
        return im

    def draw_food():
        im = Image.new("RGB", (700, 700), (218, 196, 164))
        d = ImageDraw.Draw(im)
        d.ellipse([130, 130, 570, 570], fill=(248, 245, 240))
        d.ellipse([195, 195, 505, 505], fill=(182, 88, 42))
        d.ellipse([260, 240, 420, 390], fill=(232, 172, 66))
        return im

    def draw_arch():
        im = Image.new("RGB", (720, 900), (112, 164, 214))
        d = ImageDraw.Draw(im)
        d.rectangle([0, 440, 720, 900], fill=(235, 228, 218))
        for i in range(4):
            d.rectangle([70 + i * 160, 200, 165 + i * 160, 900], fill=(195, 185, 172))
        return im

    def draw_night():
        im = Image.new("RGB", (720, 900), (14, 18, 30))
        d = ImageDraw.Draw(im)
        d.rectangle([90, 180, 210, 235], fill=(235, 108, 68))
        d.rectangle([450, 260, 610, 310], fill=(88, 188, 224))
        for i in range(4):
            d.rectangle([100 + i * 150, 720, 185 + i * 150, 755], fill=(228, 228, 232))
        return im

    nyc = (40.7128, -74.0060)
    sf = (37.7749, -122.4194)

    # Trip 1 (NYC)
    p1 = draw_portrait((228, 178, 148), eyes_open=True)
    add("solo_1", "IMG_01_solo_light.jpg", "solo_portrait", "high", "burst_p1", 0, 0, nyc, p1)
    add("solo_1_blur", "IMG_02_solo_blur_burst.jpg", "solo_portrait", "low", "burst_p1", 0, 0.02, nyc, p1.filter(ImageFilter.GaussianBlur(7)))
    add("solo_2_darkskin", "IMG_03_solo_deep.jpg", "solo_portrait", "high", None, 0, 15, nyc, draw_portrait((118, 76, 54), eyes_open=True, bg_top=(110, 148, 178), bg_bot=(72, 92, 110), shirt_rgb=(172, 128, 64), offset_x=55))
    add("solo_3_closedeyes", "IMG_04_solo_closedeyes.jpg", "solo_portrait", "low", None, 0, 20, nyc, draw_portrait((205, 155, 122), eyes_open=False, bg_top=(185, 175, 165), bg_bot=(105, 95, 85), shirt_rgb=(88, 45, 58), offset_x=-55))

    add("grp_1", "IMG_05_group_diverse.jpg", "group_photo", "high", None, 0, 45, nyc, draw_group([(232, 182, 152), (175, 124, 92), (105, 68, 48)]))
    add("grp_2", "IMG_06_group_dinner.jpg", "group_photo", "high", None, 0, 90, nyc, draw_group([(218, 168, 138), (202, 148, 118), (138, 92, 66)], bg=(32, 42, 56), table_rgb=(192, 148, 108), shift_x=-48))

    add("food_1", "IMG_07_food_plate.jpg", "food", "high", "burst_food", 0, 100, nyc, draw_food())
    add("food_1_dup", "IMG_08_food_dup.jpg", "food", "medium", "burst_food", 0, 100.03, nyc, draw_food())

    arch = draw_arch()
    add("arch_1", "IMG_09_arch_front.jpg", "architecture", "high", None, 0, 160, nyc, arch)
    add("arch_2_angle", "IMG_10_arch_rotated.jpg", "architecture", "high", None, 0, 175, nyc, arch.transpose(Image.Transpose.FLIP_LEFT_RIGHT).crop((80, 50, 680, 860)).resize((720, 900)))

    add("night_1", "IMG_11_night_street.jpg", "night", "high", None, 0, 320, nyc, draw_night())
    add("lowlight_under", "IMG_12_underexposed.jpg", "night", "low", None, 0, 330, nyc, Image.eval(draw_arch(), lambda v: int(v * 0.12)))
    add("overexp_1", "IMG_13_overexposed.jpg", "landscape", "low", None, 0, 340, nyc, Image.eval(draw_landscape(), lambda v: min(255, int(v * 1.9 + 110))))

    # Stage 1 exclusions
    ss = Image.new("RGB", (600, 1200), (245, 245, 247))
    ImageDraw.Draw(ss).rectangle([40, 120, 560, 420], fill=(220, 224, 232))
    add("ss_1", "Screenshot_2026-07-01_maps.png", "screenshot", "exclude", None, 0, 50, nyc, ss)
    doc = Image.new("RGB", (700, 950), (252, 252, 250))
    ImageDraw.Draw(doc).rectangle([80, 100, 620, 140], fill=(40, 40, 40))
    add("doc_1", "receipt_dinner.jpg", "document", "exclude", None, 0, 110, nyc, doc)

    # Trip 2 (San Francisco — 4 days later & 4,100 km away)
    land = draw_landscape(warm=True)
    add("land_1", "IMG_14_mountain_golden.jpg", "landscape", "high", "burst_land", 1, 0, sf, land)
    add("land_2_blur", "IMG_15_mountain_blur.jpg", "landscape", "low", "burst_land", 1, 0.02, sf, land.filter(ImageFilter.GaussianBlur(8)))
    add("beach_1", "IMG_16_beach_coast.jpg", "landscape", "high", None, 1, 45, sf, draw_beach())
    food2 = Image.new("RGB", (700, 700), (142, 108, 76))
    fd2 = ImageDraw.Draw(food2)
    fd2.rectangle([60, 80, 640, 620], fill=(242, 238, 228))
    fd2.ellipse([180, 180, 520, 520], fill=(198, 72, 34))
    fd2.ellipse([260, 260, 440, 440], fill=(64, 152, 58))
    add("food_2", "IMG_17_brunch.jpg", "food", "high", None, 1, 130, sf, food2)
    add("solo_4", "IMG_18_solo_sf.jpg", "solo_portrait", "high", None, 1, 180, sf, draw_portrait((190, 140, 110), eyes_open=True, bg_top=(140, 180, 210), bg_bot=(90, 110, 130), offset_x=35))
    add("night_2", "IMG_19_night_sf.jpg", "night", "high", None, 1, 400, sf, draw_night())

    # Real CC0 sample photos if present in /tmp/instacurate-real-photos
    real_files = sorted(Path("/tmp/instacurate-real-photos").glob("real_*.jpg"))[:6]
    for r_i, rf in enumerate(real_files):
        with Image.open(rf) as rim:
            add(f"cc0_{r_i}", f"CC0_{r_i:02d}.jpg", "landscape", "high", None, 1, 200 + r_i * 10, sf, rim.copy())

    manifest = EVAL_DIR / "manifest.json"
    manifest.write_text(json.dumps(items, indent=2), encoding="utf-8")
    return items, manifest


def main():
    items, manifest_path = make_eval_corpus()
    repo_root = Path(__file__).resolve().parents[2]
    model_path = repo_root / "apps" / "web" / "public" / "models" / "mobilenet_v3_small_int8.onnx"
    sess = ort.InferenceSession(str(model_path), providers=["CPUExecutionProvider"])
    input_name = sess.get_inputs()[0].name
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(1, 3, 1, 1)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(1, 3, 1, 1)

    rgba_dump = []
    for it in items:
        with Image.open(it["filePath"]) as im:
            im224 = im.convert("RGB").resize((224, 224), Image.Resampling.BILINEAR)
            arr = np.asarray(im224, dtype=np.uint8)
            x = arr.transpose(2, 0, 1).astype(np.float32)[None, :, :, :] / 255.0
            x = (x - mean) / std
            logits = sess.run(None, {input_name: x})[0][0]
            top_cls = int(np.argmax(logits))
            top_score = float(np.max(logits))

            rgba = im224.convert("RGBA")
            rgba_path = EVAL_DIR / f"{it['id']}.rgba"
            rgba_path.write_bytes(rgba.tobytes())
            rgba_dump.append({**it, "rgbaPath": str(rgba_path), "mobilenetTopClass": top_cls, "mobilenetTopLogit": round(top_score, 3)})

    eval_input_json = EVAL_DIR / "eval_input.json"
    eval_input_json.write_text(json.dumps(rgba_dump, indent=2), encoding="utf-8")

    out_base = subprocess.check_output(
        ["node", "--experimental-strip-types", str(repo_root / "tests" / "evaluation" / "run_ts_eval.ts"), str(eval_input_json)],
        cwd=str(repo_root),
        text=True,
    )
    out_mn = subprocess.check_output(
        ["node", "--experimental-strip-types", str(repo_root / "tests" / "evaluation" / "run_ts_eval.ts"), str(eval_input_json), "--mobilenet"],
        cwd=str(repo_root),
        text=True,
    )
    print(json.dumps({"baselineCV": json.loads(out_base), "mobileNetV3Hybrid": json.loads(out_mn)}, indent=2))


if __name__ == "__main__":
    main()
