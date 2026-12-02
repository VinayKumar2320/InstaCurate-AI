import Foundation
import CoreImage
import CoreImage.CIFilterBuiltins
import CoreLocation
import UIKit
import Vision

final class VisionCurationEngine {
    private let ciContext = CIContext(options: [.useSoftwareRenderer: false])

    func evaluateStage1(_ asset: PhotoAssetRef) -> String? {
        if asset.isScreenshot { return "screenshot" }
        if min(asset.width, asset.height) > 0 && (min(asset.width, asset.height) < 320 || max(asset.width, asset.height) < 480) {
            return "too_small"
        }
        return nil
    }

    func analyze(asset: PhotoAssetRef, image: UIImage) async -> PhotoAnalysis {
        if let reason = evaluateStage1(asset) {
            return PhotoAnalysis(
                assetId: asset.id,
                stage1Excluded: true,
                exclusionReason: reason,
                category: .detail,
                dHash: 0,
                sharpness: 0,
                exposure: 0.5,
                contrast: 0.3,
                warmth: 0,
                cropFit: 0.5,
                faceCount: 0,
                eyesOpenConfidence: 0,
                aestheticScore: 0.1
            )
        }

        let pixelMetrics = computePixelMetricsAndDHash(image: image)
        var detectedFaces = 0
        var eyesOpenConfidence = 0.0
        var inferredCategory: PhotoCategory = .candidMoment

        if let cgImage = image.cgImage {
            let faceReq = VNDetectFaceRectanglesRequest()
            let landmarksReq = VNDetectFaceLandmarksRequest()
            let classifyReq = VNClassifyImageRequest()
            let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
            try? handler.perform([faceReq, landmarksReq, classifyReq])

            detectedFaces = landmarksReq.results?.count ?? faceReq.results?.count ?? 0
            if let landmarkFaces = landmarksReq.results, !landmarkFaces.isEmpty {
                var openEyeHits = 0
                for face in landmarkFaces {
                    if let left = face.landmarks?.leftEye, let right = face.landmarks?.rightEye,
                       left.pointCount >= 4, right.pointCount >= 4 {
                        openEyeHits += 1
                    }
                }
                eyesOpenConfidence = Double(openEyeHits) / Double(landmarkFaces.count)
            } else {
                eyesOpenConfidence = detectedFaces > 0 ? 0.65 : 0.0
            }

            if detectedFaces == 1 {
                inferredCategory = .soloPortrait
            } else if detectedFaces > 1 {
                inferredCategory = .groupPhoto
            } else if let top = classifyReq.results?.first {
                let id = top.identifier.lowercased()
                if id.contains("food") || id.contains("dish") || id.contains("coffee") {
                    inferredCategory = .food
                } else if id.contains("landscape") || id.contains("mountain") || id.contains("beach") || id.contains("sky") {
                    inferredCategory = .landscape
                } else if id.contains("architecture") || id.contains("building") {
                    inferredCategory = .architecture
                } else if id.contains("plant") || id.contains("forest") || id.contains("tree") {
                    inferredCategory = .nature
                } else if id.contains("night") {
                    inferredCategory = .night
                }
            }
        }

        let ratio = asset.height > 0 ? Double(asset.width) / Double(asset.height) : 1.0
        let cropFit = max(0.0, min(1.0, 1.0 - abs(log(ratio / 0.8)) / 1.1))
        let aestheticScore = max(0.0, min(1.0, 0.32 * pixelMetrics.exposure + 0.28 * pixelMetrics.contrast + 0.25 * pixelMetrics.sharpness + 0.15 * cropFit))

        return PhotoAnalysis(
            assetId: asset.id,
            stage1Excluded: false,
            exclusionReason: nil,
            category: inferredCategory,
            dHash: pixelMetrics.dHash,
            sharpness: pixelMetrics.sharpness,
            exposure: pixelMetrics.exposure,
            contrast: pixelMetrics.contrast,
            warmth: pixelMetrics.warmth,
            cropFit: cropFit,
            faceCount: detectedFaces,
            eyesOpenConfidence: eyesOpenConfidence,
            aestheticScore: aestheticScore
        )
    }

    private func computePixelMetricsAndDHash(image: UIImage) -> (sharpness: Double, exposure: Double, contrast: Double, warmth: Double, dHash: UInt64) {
        let w = 64
        let h = 64
        let colorSpace = CGColorSpaceCreateDeviceRGB()
        var bytes = [UInt8](repeating: 0, count: w * h * 4)
        guard let ctx = CGContext(
            data: &bytes,
            width: w,
            height: h,
            bitsPerComponent: 8,
            bytesPerRow: w * 4,
            space: colorSpace,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
        ), let cg = image.cgImage else {
            return (0.6, 0.7, 0.5, 0.0, 0)
        }
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))

        var luma = [Double](repeating: 0, count: w * h)
        var sumLuma = 0.0
        var sumWarm = 0.0
        for i in 0..<(w * h) {
            let p = i * 4
            let r = Double(bytes[p])
            let g = Double(bytes[p + 1])
            let b = Double(bytes[p + 2])
            let y = 0.299 * r + 0.587 * g + 0.114 * b
            luma[i] = y
            sumLuma += y
            sumWarm += (r - b) / 255.0
        }

        let n = Double(w * h)
        let mean = sumLuma / n
        var varSum = 0.0
        for v in luma { varSum += (v - mean) * (v - mean) }
        let stdLuma = sqrt(varSum / n)

        var lapSum = 0.0
        var lapSq = 0.0
        var cnt = 0
        for y in 1..<(h - 1) {
            for x in 1..<(w - 1) {
                let idx = y * w + x
                let lap = luma[idx - 1] + luma[idx + 1] + luma[idx - w] + luma[idx + w] - 4.0 * luma[idx]
                lapSum += lap
                lapSq += lap * lap
                cnt += 1
            }
        }
        let lapMean = lapSum / Double(max(1, cnt))
        let lapVar = max(0.0, lapSq / Double(max(1, cnt)) - lapMean * lapMean)
        let sharpness = min(1.0, max(0.0, log1p(lapVar) / 7.2))
        let exposure = min(1.0, max(0.0, 1.0 - abs(mean / 255.0 - 0.48) * 1.9))
        let contrast = min(1.0, max(0.0, stdLuma / 70.0))
        let warmth = min(1.0, max(-1.0, (sumWarm / n) * 2.2))

        var dHash: UInt64 = 0
        var bit = 0
        for y in 0..<8 {
            let sy = (y * h) / 8
            for x in 0..<8 {
                let sx0 = (x * w) / 9
                let sx1 = ((x + 1) * w) / 9
                if luma[sy * w + sx0] > luma[sy * w + sx1] {
                    dHash |= (1 << bit)
                }
                bit += 1
            }
        }
        return (sharpness, exposure, contrast, warmth, dHash)
    }

    func applyCinematicCoreImagePreview(to image: UIImage, preset: AestheticType) -> UIImage {
        guard let ciInput = CIImage(image: image) else { return image }
        let colorCtrl = CIFilter.colorControls()
        colorCtrl.inputImage = ciInput
        switch preset {
        case .cinematicTravel:
            colorCtrl.contrast = 1.12
            colorCtrl.saturation = 0.94
        case .vintageFilm:
            colorCtrl.contrast = 1.05
            colorCtrl.saturation = 0.86
        case .moody:
            colorCtrl.contrast = 1.18
            colorCtrl.brightness = -0.06
            colorCtrl.saturation = 0.84
        case .minimal:
            colorCtrl.saturation = 0.82
        default:
            colorCtrl.contrast = 1.04
        }
        guard let out = colorCtrl.outputImage,
              let cg = ciContext.createCGImage(out, from: out.extent) else {
            return image
        }
        return UIImage(cgImage: cg, scale: image.scale, orientation: image.imageOrientation)
    }

    func detectDuplicates(assets: [PhotoAssetRef], analyses: [String: PhotoAnalysis]) -> [DuplicateCluster] {
        let active = assets.filter { analyses[$0.id]?.stage1Excluded == false }
        guard active.count >= 2 else { return [] }

        var parent = Dictionary(uniqueKeysWithValues: active.map { ($0.id, $0.id) })
        func find(_ id: String) -> String {
            var cur = id
            while parent[cur] != cur { cur = parent[cur] ?? cur }
            return cur
        }
        func union(_ a: String, _ b: String) {
            let ra = find(a), rb = find(b)
            if ra != rb { parent[rb] = ra }
        }

        // 4 x 16-bit LSH bands
        var bands: [[UInt16: [String]]] = Array(repeating: [:], count: 4)
        for asset in active {
            guard let an = analyses[asset.id] else { continue }
            var candidates = Set<String>()
            for b in 0..<4 {
                let key = UInt16((an.dHash >> (b * 16)) & 0xFFFF)
                if let bucket = bands[b][key] {
                    for id in bucket { candidates.insert(id) }
                }
                bands[b][key, default: []].append(asset.id)
            }
            for candId in candidates where find(candId) != find(asset.id) {
                if let cAn = analyses[candId], (an.dHash ^ cAn.dHash).nonzeroBitCount <= 10 {
                    union(candId, asset.id)
                }
            }
        }

        return Dictionary(grouping: active, by: { find($0.id) }).values
            .filter { $0.count >= 2 }
            .map { group in
                let sorted = group.sorted { a, b in
                    let aa = analyses[a.id], bb = analyses[b.id]
                    let sa = (aa?.aestheticScore ?? 0) * 0.5 + (aa?.sharpness ?? 0) * 0.5
                    let sb = (bb?.aestheticScore ?? 0) * 0.5 + (bb?.sharpness ?? 0) * 0.5
                    return sa > sb
                }
                return DuplicateCluster(representativeId: sorted[0].id, memberIds: sorted.map(\.id))
            }
    }

    func discoverEvents(assets: [PhotoAssetRef], analyses: [String: PhotoAnalysis]) -> [PhotoEvent] {
        let sorted = assets.filter { analyses[$0.id]?.stage1Excluded == false }.sorted { $0.createdAt < $1.createdAt }
        guard !sorted.isEmpty else { return [] }

        var groups: [[PhotoAssetRef]] = []
        var current: [PhotoAssetRef] = []
        var lastLoc: CLLocation?

        for asset in sorted {
            let loc = asset.latitude != nil && asset.longitude != nil
                ? CLLocation(latitude: asset.latitude!, longitude: asset.longitude!)
                : nil
            if current.isEmpty {
                current.append(asset)
                if loc != nil { lastLoc = loc }
            } else {
                let gap = asset.createdAt.timeIntervalSince(current.last!.createdAt)
                let distKm = (loc != nil && lastLoc != nil) ? loc!.distance(from: lastLoc!) / 1000.0 : 0
                if gap > 18 * 3600 || distKm > 40 {
                    groups.append(current)
                    current = [asset]
                    lastLoc = loc
                } else {
                    current.append(asset)
                    if loc != nil { lastLoc = loc }
                }
            }
        }
        if !current.isEmpty { groups.append(current) }

        return groups.enumerated().map { idx, g in
            let lats = g.compactMap(\.latitude)
            let lons = g.compactMap(\.longitude)
            return PhotoEvent(
                eventId: "evt_\(idx)_\(Int(g[0].createdAt.timeIntervalSince1970))",
                title: g.last!.createdAt.timeIntervalSince(g[0].createdAt) > 24 * 3600 ? "Trip #\(idx + 1)" : "Moments #\(idx + 1)",
                startDate: g[0].createdAt,
                endDate: g.last!.createdAt,
                assetIds: g.map(\.id),
                centroidLat: lats.isEmpty ? nil : lats.reduce(0, +) / Double(lats.count),
                centroidLon: lons.isEmpty ? nil : lons.reduce(0, +) / Double(lons.count)
            )
        }.reversed()
    }

    func generateThreeDrafts(
        assets: [PhotoAssetRef],
        analyses: [String: PhotoAnalysis],
        clusters: [DuplicateCluster],
        profile: UserStyleProfile,
        excludedExportedIds: Set<String> = []
    ) -> [CarouselDraft] {
        let nonBestDups = Set(clusters.flatMap { $0.memberIds.dropFirst() })
        let eligible = assets.filter {
            analyses[$0.id]?.stage1Excluded == false &&
                !nonBestDups.contains($0.id) &&
                !(profile.dontRepeatLastPost && excludedExportedIds.contains($0.id))
        }
        guard !eligible.isEmpty else { return [] }

        var aesthetics: [AestheticType] = []
        for a in profile.preferredAesthetics + [.cinematicTravel, .casualPhotoDump, .editorial] where !aesthetics.contains(a) {
            aesthetics.append(a)
            if aesthetics.count == 3 { break }
        }

        var usedCounts: [String: Int] = [:]
        var drafts: [CarouselDraft] = []

        for (dIdx, aes) in aesthetics.enumerated() {
            var remaining = eligible
            var selected: [(PhotoAssetRef, Double)] = []
            let target = min(profile.photosPerPost, remaining.count)

            while selected.count < target && !remaining.isEmpty {
                var bestIdx = 0
                var bestMmr = -Double.infinity
                var bestScore = 0.0

                for (i, cand) in remaining.enumerated() {
                    guard let an = analyses[cand.id] else { continue }
                    let hasFaces = an.faceCount > 0
                    let wAesth = hasFaces ? 0.35 : 0.4375
                    let wSharp = hasFaces ? 0.25 : 0.3125
                    let wCrop = hasFaces ? 0.20 : 0.25
                    let wFace = hasFaces ? 0.20 : 0.0
                    let raw = wAesth * an.aestheticScore + wSharp * an.sharpness + wCrop * an.cropFit + wFace * an.eyesOpenConfidence

                    let maxSim = selected.map { sel, _ -> Double in
                        guard let sAn = analyses[sel.id] else { return 0 }
                        return 1.0 - Double((an.dHash ^ sAn.dHash).nonzeroBitCount) / 64.0
                    }.max() ?? 0.0
                    let crossPenalty = Double(usedCounts[cand.id] ?? 0) * 0.55
                    let mmr = 0.68 * raw - 0.32 * maxSim - crossPenalty
                    if mmr > bestMmr {
                        bestMmr = mmr
                        bestIdx = i
                        bestScore = raw
                    }
                }
                let picked = remaining.remove(at: bestIdx)
                selected.append((picked, bestScore))
                usedCounts[picked.id, default: 0] += 1
            }

            let slides = selected.enumerated().map { idx, pair in
                DraftSlide(
                    assetId: pair.0.id,
                    role: idx == 0 ? "cover" : (idx == selected.count - 1 ? "closing" : (analyses[pair.0.id]?.category.rawValue ?? "moment")),
                    score: pair.1,
                    reason: idx == 0 ? "Strong cover-image candidate" : "Adds visual variety to carousel"
                )
            }

            drafts.append(
                CarouselDraft(
                    draftId: "ios_draft_\(dIdx)_\(Int(Date().timeIntervalSince1970))",
                    title: aes.rawValue,
                    aesthetic: aes,
                    slides: slides,
                    captions: [
                        "Started early, stayed for the late light.",
                        "A few favorites from the camera roll.",
                        "Still frames."
                    ],
                    musicSuggestions: [
                        "Sunset Lover — Petit Biscuit",
                        "Sunday Best — Surfaces",
                        "Merry Christmas Mr. Lawrence — Ryuichi Sakamoto"
                    ]
                )
            )
        }
        return drafts
    }
}
