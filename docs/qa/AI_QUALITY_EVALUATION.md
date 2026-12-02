# InstaCurate AI — AI Photo-Selection Quality Evaluation

**Evaluation Harness:** [`tests/evaluation/eval_ai_quality.py`](../../tests/evaluation/eval_ai_quality.py) & [`tests/evaluation/run_ts_eval.ts`](../../tests/evaluation/run_ts_eval.ts)  
**Optional Neural Model:** `mobilenet_v3_small_int8.onnx` (`5,357,948 bytes`, SHA-256 `ad4a68661dd5d68b923f47cc33529dd75237a5168575cf401dfec84db40b9e10`)

---

## 1. Labeled Evaluation Corpus (27 Items)

To legally evaluate AI photo curation without third-party scraping or private personal photos, we built a reproducible **27-item corpus** combining:
- **6 Public CC0 `1080×1350` real photographs** (`cc0_0`–`cc0_5`, sourced from public sample photography)
- **21 deterministic reference cases** spanning diverse portrait skin tones (`solo_1`, `solo_2_darkskin`, `solo_4`), open vs. closed eyes (`solo_3_closedeyes`), multi-person groups (`grp_1`, `grp_2`), blur bursts (`solo_1_blur`, `land_2_blur`), food plates (`food_1`, `food_1_dup`, `food_2`), architecture angles (`arch_1`, `arch_2_angle`), low-light/night scenes (`night_1`, `night_2`, `lowlight_under`), overexposed highlights (`overexp_1`), coastal landscape (`beach_1`), Stage 1 exclusions (`ss_1` screenshot, `doc_1` receipt), and 2 distinct GPS trips (NYC & San Francisco, `4 days` and `4,100 km` apart).

---

## 2. Quantitative Metrics (`baselineCV` vs `mobileNetV3Hybrid`)

| Metric | Baseline CV Pipeline | MobileNetV3-Small Hybrid | Interpretation |
|---|---:|---:|---|
| **Stage 1 Accuracy (Exclusions vs. Valid)** | **27 / 27 (100%)** | **27 / 27 (100%)** | Screenshots & documents filtered cleanly; all valid JPEGs kept. |
| **Duplicate Clustering Recall** | **1.000 (100%)** | **1.000 (100%)** | All true burst/duplicate pairs detected and grouped. |
| **Duplicate Clustering Precision** | **0.750** *(up from 0.158)* | **0.750** | Color/exposure/warmth guard stopped false merges on portraits & overexposed landscape (`overexp_1`), leaving 1 synthetic night-template false pair (`night_1\|night_2`) and **0 false merges on real CC0 photos**. |
| **Top-5 Precision vs. Low-Quality Tier** | **1.000 (100%)** | **1.000 (100%)** | Top 5 ranked picks (`cc0_0`..`cc0_5`) contained zero blurred, overexposed, underexposed, or closed-eye photos. |
| **Draft Overlap (Draft A vs. B / A vs. C)** | **0 / 0** | **0 / 0** | MMR diversity penalty produces 3 distinct carousels. |
| **Macro Trip Discovery** | **2 / 2** | **2 / 2** | Cleanly separated NYC and San Francisco trips by GPS + timestamp gap. |
| **Category Accuracy (19 synthetic scenes)** | **10 / 19 (52.6%)** | **5 / 19 (26.3%)** | See §3 honest model analysis below. |
| **Open-Eye vs. Closed-Eye Score (`solo_1` vs `solo_3`)** | `0.806` vs `0.788` | `0.802` vs `0.782` | Higher composition contrast favored open eyes slightly, though **no eye-blink detector runs in TypeScript/Android** (§3). |
| **Preference Learning Rank Shift (`5x` food upvotes)** | Rank `10 → 9` | `11 → 11` | Upvoting `food` boosted `food_1` under Baseline CV. |

---

## 3. Real-Photo Neural Inference Verification & Honest Limits

Running `mobilenet_v3_small_int8.onnx` via ONNX Runtime on the **6 real `1080×1350` CC0 photographs** produced confident natural-scene predictions:
- `cc0_0`: ImageNet class `718` (*pier*, logit `11.15`) → mapped **`architecture`**
- `cc0_1`: ImageNet class `460` (*breakwater*, logit `10.48`) → mapped **`architecture`**
- `cc0_2`: ImageNet class `972` (*cliff*, logit `9.42`) → mapped **`landscape`**
- `cc0_3`: ImageNet class `976` (*promontory*, logit `9.86`) → mapped **`landscape`**
- `cc0_4`: ImageNet class `839` (*suspension bridge*, logit `9.93`) → unmapped fallback to CV baseline
- `cc0_5`: ImageNet class `796` (*ski*, logit `8.14`) → unmapped fallback to CV baseline

### Critical ML Truthfulness Findings
1. **What `MobileNetV3-Small INT8` Actually Does:** It is an INT8-quantized **1,000-class ImageNet object/scene classifier** (`cos_sim = 0.9998` vs FP32), **not** an aesthetic scorer or face-expression detector. On real photographs it enriches category tags (`food`, `landscape`, `architecture`, `nature`); on flat geometric cartoons/drawings it misclassifies shapes (`detail`), which is why **CV Baseline** remains the authoritative source for sharpness, exposure, clipping, warmth, and composition quality.
2. **Biometric / Eye-Openness Parity:**
   - **Native iOS** invokes Apple Vision (`VNDetectFaceRectanglesRequest` + `VNDetectFaceLandmarksRequest`) to check face presence and eye landmark visibility.
   - **PWA & Native Android** rely on non-biometric chrominance + center-energy cues for portrait grouping and do **not** run on-device blink/smile neural inference.
