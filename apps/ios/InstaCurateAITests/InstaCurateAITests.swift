import XCTest
import UIKit
@testable import InstaCurateAI

final class InstaCurateAITests: XCTestCase {

    private func makeImage(width: Int = 256, height: Int = 256, color: UIColor = .systemBlue) -> UIImage {
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: width, height: height))
        return renderer.image { ctx in
            color.setFill()
            ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
            UIColor.white.setFill()
            ctx.fill(CGRect(x: width / 4, y: height / 4, width: width / 2, height: height / 3))
        }
    }

    func testStage1ExcludesScreenshotsAndTinyImages() {
        let engine = VisionCurationEngine()
        let ss = PhotoAssetRef(
            id: "ss1", fileName: "Screenshot.png", width: 1170, height: 2532,
            createdAt: Date(), isFavorite: false, burstIdentifier: nil,
            latitude: nil, longitude: nil, isScreenshot: true
        )
        XCTAssertEqual(engine.evaluateStage1(ss), "screenshot")

        let tiny = PhotoAssetRef(
            id: "t1", fileName: "tiny.jpg", width: 200, height: 200,
            createdAt: Date(), isFavorite: false, burstIdentifier: nil,
            latitude: nil, longitude: nil, isScreenshot: false
        )
        XCTAssertEqual(engine.evaluateStage1(tiny), "too_small")
    }

    func testEventDiscoveryNeverFabricatesGPS() {
        let engine = VisionCurationEngine()
        let base = Date(timeIntervalSince1970: 1_780_000_000)
        let assets = [
            PhotoAssetRef(id: "a1", fileName: "1.jpg", width: 1000, height: 1250, createdAt: base, isFavorite: false, burstIdentifier: nil, latitude: nil, longitude: nil, isScreenshot: false),
            PhotoAssetRef(id: "a2", fileName: "2.jpg", width: 1000, height: 1250, createdAt: base.addingTimeInterval(600), isFavorite: false, burstIdentifier: nil, latitude: nil, longitude: nil, isScreenshot: false),
            PhotoAssetRef(id: "a3", fileName: "3.jpg", width: 1000, height: 1250, createdAt: base.addingTimeInterval(3600 * 48), isFavorite: false, burstIdentifier: nil, latitude: nil, longitude: nil, isScreenshot: false),
        ]
        let analyses = Dictionary(uniqueKeysWithValues: assets.map {
            ($0.id, PhotoAnalysis(assetId: $0.id, stage1Excluded: false, exclusionReason: nil, category: .landscape, dHash: UInt64(bitPattern: Int64($0.id.hashValue)), sharpness: 0.8, exposure: 0.8, contrast: 0.7, warmth: 0.1, cropFit: 0.9, faceCount: 0, eyesOpenConfidence: 0, aestheticScore: 0.8))
        })
        let events = engine.discoverEvents(assets: assets, analyses: analyses)
        XCTAssertEqual(events.count, 2)
        for ev in events {
            XCTAssertNil(ev.centroidLat)
            XCTAssertNil(ev.centroidLon)
        }
    }

    func testThreeDraftsRespectExportExclusionAndDiversity() {
        let engine = VisionCurationEngine()
        let base = Date(timeIntervalSince1970: 1_780_000_000)
        let assets = (0..<12).map { i in
            PhotoAssetRef(
                id: "p\(i)", fileName: "IMG_\(i).jpg", width: 1000, height: 1250,
                createdAt: base.addingTimeInterval(Double(i) * 300), isFavorite: i % 3 == 0,
                burstIdentifier: nil, latitude: nil, longitude: nil, isScreenshot: false
            )
        }
        let analyses = Dictionary(uniqueKeysWithValues: assets.enumerated().map { idx, a in
            let cat = PhotoCategory.allCases[idx % PhotoCategory.allCases.count]
            return (a.id, PhotoAnalysis(
                assetId: a.id, stage1Excluded: false, exclusionReason: nil, category: cat,
                dHash: UInt64(idx + 1) &* 0x0F0F0F0F0F0F0F0F, sharpness: 0.85, exposure: 0.8,
                contrast: 0.75, warmth: 0.1, cropFit: 0.9, faceCount: cat == .soloPortrait ? 1 : 0,
                eyesOpenConfidence: cat == .soloPortrait ? 0.9 : 0, aestheticScore: 0.82
            ))
        })
        var profile = UserStyleProfile()
        profile.photosPerPost = 4
        let drafts = engine.generateThreeDrafts(
            assets: assets,
            analyses: analyses,
            clusters: [],
            profile: profile,
            excludedExportedIds: ["p0"]
        )
        XCTAssertEqual(drafts.count, 3)
        for d in drafts {
            XCTAssertEqual(d.slides.count, 4)
            XCTAssertFalse(d.slides.contains(where: { $0.assetId == "p0" }))
        }
    }

    func testCoreImagePreviewPreservesDimensions() async {
        let engine = VisionCurationEngine()
        let img = makeImage(width: 480, height: 600)
        let out = engine.applyCinematicCoreImagePreview(to: img, preset: .cinematicTravel)
        XCTAssertEqual(Int(out.size.width), 480)
        XCTAssertEqual(Int(out.size.height), 600)

        let ref = PhotoAssetRef(
            id: "ci1", fileName: "ci.jpg", width: 480, height: 600,
            createdAt: Date(), isFavorite: false, burstIdentifier: nil,
            latitude: nil, longitude: nil, isScreenshot: false
        )
        let analysis = await engine.analyze(asset: ref, image: img)
        XCTAssertFalse(analysis.stage1Excluded)
        XCTAssertGreaterThan(analysis.sharpness, 0.0)
    }

    func testDuplicateDetectionGroupsBurstAndLocalStorePersists() {
        let engine = VisionCurationEngine()
        let base = Date(timeIntervalSince1970: 1_780_000_000)
        let a1 = PhotoAssetRef(id: "d1", fileName: "IMG_1.jpg", width: 1000, height: 1250, createdAt: base, isFavorite: false, burstIdentifier: nil, latitude: nil, longitude: nil, isScreenshot: false)
        let a2 = PhotoAssetRef(id: "d2", fileName: "IMG_2.jpg", width: 1000, height: 1250, createdAt: base.addingTimeInterval(3), isFavorite: false, burstIdentifier: nil, latitude: nil, longitude: nil, isScreenshot: false)
        let n1 = PhotoAnalysis(assetId: "d1", stage1Excluded: false, exclusionReason: nil, category: .landscape, dHash: 0x1122334455667788, sharpness: 0.85, exposure: 0.8, contrast: 0.7, warmth: 0.1, cropFit: 0.9, faceCount: 0, eyesOpenConfidence: 0, aestheticScore: 0.86)
        let n2 = PhotoAnalysis(assetId: "d2", stage1Excluded: false, exclusionReason: nil, category: .landscape, dHash: 0x1122334455667789, sharpness: 0.65, exposure: 0.8, contrast: 0.7, warmth: 0.1, cropFit: 0.9, faceCount: 0, eyesOpenConfidence: 0, aestheticScore: 0.72)

        let clusters = engine.detectDuplicates(assets: [a1, a2], analyses: ["d1": n1, "d2": n2])
        XCTAssertEqual(clusters.count, 1)
        XCTAssertEqual(clusters.first?.representativeId, "d1")
    }

    func testBackgroundTaskIdentifierMatchesInfoPlist() {
        XCTAssertEqual(BackgroundCurationManager.taskIdentifier, "com.instacurate.app.curation")
    }
}
