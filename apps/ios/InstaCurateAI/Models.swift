import Foundation
import CoreLocation

enum AestheticType: String, CaseIterable, Codable, Identifiable {
    case cinematicTravel = "Cinematic Travel"
    case casualPhotoDump = "Casual Photo Dump"
    case editorial = "Editorial"
    case minimal = "Minimal"
    case vintageFilm = "Vintage Film"
    case moody = "Moody"

    var id: String { rawValue }
}

enum PhotoCategory: String, Codable, CaseIterable {
    case soloPortrait
    case groupPhoto
    case landscape
    case architecture
    case food
    case candidMoment
    case detail
    case night
    case nature
}

enum ProcessingMode: String, CaseIterable, Codable, Identifiable {
    case automatic = "Automatic"
    case fast = "Fast"
    case batterySaver = "Battery Saver"
    case chargingOnly = "Charging Only"
    case manual = "Manual"

    var id: String { rawValue }
}

struct PhotoAssetRef: Identifiable, Codable {
    let id: String
    let fileName: String
    let width: Int
    let height: Int
    let createdAt: Date
    let isFavorite: Bool
    let burstIdentifier: String?
    let latitude: Double?
    let longitude: Double?
    let isScreenshot: Bool
}

struct PhotoAnalysis: Identifiable, Codable {
    var id: String { assetId }
    let assetId: String
    let stage1Excluded: Bool
    let exclusionReason: String?
    let category: PhotoCategory
    let dHash: UInt64
    let sharpness: Double
    let exposure: Double
    let contrast: Double
    let warmth: Double
    let cropFit: Double
    let faceCount: Int
    let eyesOpenConfidence: Double
    let aestheticScore: Double
}

struct DuplicateCluster: Identifiable, Codable {
    var id: String { representativeId }
    let representativeId: String
    let memberIds: [String]
}

struct PhotoEvent: Identifiable, Codable {
    var id: String { eventId }
    let eventId: String
    var title: String
    let startDate: Date
    let endDate: Date
    let assetIds: [String]
    let centroidLat: Double?
    let centroidLon: Double?
}

struct DraftSlide: Identifiable, Codable {
    var id: String { assetId }
    let assetId: String
    let role: String
    let score: Double
    let reason: String
}

struct CarouselDraft: Identifiable, Codable {
    var id: String { draftId }
    let draftId: String
    let title: String
    let aesthetic: AestheticType
    var slides: [DraftSlide]
    var captions: [String]
    let musicSuggestions: [String]
    var approved: Bool = false
}

struct UserStyleProfile: Codable {
    var preferredAesthetics: [AestheticType] = [.cinematicTravel, .casualPhotoDump, .editorial]
    var photosPerPost: Int = 6
    var dontRepeatLastPost: Bool = true
    var stripExifOnExport: Bool = true
    var processingMode: ProcessingMode = .automatic
}
