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
    var role: String
    let score: Double
    let reason: String
}

struct CarouselDraft: Identifiable, Codable {
    var id: String { draftId }
    let draftId: String
    let title: String
    var aesthetic: AestheticType
    var slides: [DraftSlide]
    var captions: [String]
    var customCaption: String = ""
    let musicSuggestions: [String]
    var approved: Bool = false
}

struct UserStyleProfile: Codable {
    var preferredAesthetics: [AestheticType] = [.cinematicTravel, .casualPhotoDump, .editorial]
    var photosPerPost: Int = 6
    var dontRepeatLastPost: Bool = true
    var personalizationEnabled: Bool = true
    var stripExifOnExport: Bool = true
    var processingMode: ProcessingMode = .automatic
}

struct UserPreferenceWeights: Codable {
    var categoryAffinities: [String: Double] = [:]
    var aestheticAffinities: [String: Double] = [:]
    var totalFeedbackCount: Int = 0
}

enum IOSLocalStore {
    private static let profileKey = "instacurate.styleProfile"
    private static let weightsKey = "instacurate.prefWeights"
    private static let exportedKey = "instacurate.exportedIds"

    static func loadProfile() -> UserStyleProfile {
        guard let data = UserDefaults.standard.data(forKey: profileKey),
              let decoded = try? JSONDecoder().decode(UserStyleProfile.self, from: data) else {
            return UserStyleProfile()
        }
        return decoded
    }

    static func saveProfile(_ profile: UserStyleProfile) {
        if let data = try? JSONEncoder().encode(profile) {
            UserDefaults.standard.set(data, forKey: profileKey)
        }
    }

    static func loadWeights() -> UserPreferenceWeights {
        guard let data = UserDefaults.standard.data(forKey: weightsKey),
              let decoded = try? JSONDecoder().decode(UserPreferenceWeights.self, from: data) else {
            return UserPreferenceWeights()
        }
        return decoded
    }

    static func saveWeights(_ weights: UserPreferenceWeights) {
        if let data = try? JSONEncoder().encode(weights) {
            UserDefaults.standard.set(data, forKey: weightsKey)
        }
    }

    static func loadExportedIds() -> Set<String> {
        Set(UserDefaults.standard.stringArray(forKey: exportedKey) ?? [])
    }

    static func addExportedIds(_ ids: [String]) {
        var current = loadExportedIds()
        current.formUnion(ids)
        UserDefaults.standard.set(Array(current), forKey: exportedKey)
    }
}
