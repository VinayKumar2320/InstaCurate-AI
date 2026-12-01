# Model Card — `mobilenet_v3_small_int8`

- **Model ID:** `mobilenet_v3_small_int8`
- **Architecture:** MobileNetV3-Small (ImageNet-1K pretrained via `torchvision`, exported to ONNX opset 17, pre-processed with shape inference and dynamically quantized to QUInt8 on `MatMul` and `Gemm` layers)
- **License:** BSD-3-Clause (`torchvision` weights) / Apache-2.0 (MobileNetV3 architecture)
- **Download / Installed Size:** `5,357,948 bytes` (`5.36 MB`) — down from `10.18 MB` FP32
- **SHA-256 Checksum:** `ad4a68661dd5d68b923f47cc33529dd75237a5168575cf401dfec84db40b9e10`
- **Input Tensor:** `[1, 3, 224, 224]` RGB normalized (`mean=[0.485, 0.456, 0.406]`, `std=[0.229, 0.224, 0.225]`)
- **Output Tensor:** `[1, 1000]` ImageNet-1K class logits mapped locally to InstaCurate scene categories (`food`, `landscape`, `architecture`, `nature`, `candid_moment`)
- **Measured Parity & Latency (Apple M1 Pro / arm64 Darwin, ONNX Runtime 1.21.0 CPU):**
  - FP32 vs Quantized cosine similarity: `0.9998`
  - Top-1 match: `True`
  - Latency over 50 runs: `p50 = 5.40 ms`, `p95 = 8.55 ms`
- **Ethical & Privacy Boundaries:** Never used for facial recognition, attractiveness scoring, or inferring sensitive personal attributes. Strictly optional—PWA operates offline with its mathematical CV baseline even if the model is never downloaded.
