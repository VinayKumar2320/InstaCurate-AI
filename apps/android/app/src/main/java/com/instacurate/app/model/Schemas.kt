package com.instacurate.app.model

enum class AestheticType(val label: String) {
    CINEMATIC_TRAVEL("Cinematic Travel"),
    CASUAL_PHOTO_DUMP("Casual Photo Dump"),
    EDITORIAL("Editorial"),
    MINIMAL("Minimal"),
    VINTAGE_FILM("Vintage Film"),
    MOODY("Moody"),
    BRIGHT_COLORFUL("Bright & Colorful"),
    CANDID_SOCIAL("Candid Social"),
}

enum class PhotoCategory {
    SOLO_PORTRAIT,
    GROUP_PHOTO,
    LANDSCAPE,
    ARCHITECTURE,
    FOOD,
    CANDID_MOMENT,
    DETAIL,
    NIGHT,
    NATURE,
}

enum class ProcessingMode(val label: String) {
    AUTOMATIC("Automatic"),
    FAST("Fast"),
    BATTERY_SAVER("Battery Saver"),
    CHARGING_ONLY("Charging Only"),
    MANUAL("Manual"),
}

data class GeoPoint(val latitude: Double, val longitude: Double)

data class PhotoAssetRef(
    val id: String,
    val contentUri: String,
    val displayName: String,
    val mimeType: String,
    val width: Int,
    val height: Int,
    val sizeBytes: Long,
    val createdAtMs: Long,
    val location: GeoPoint? = null,
    val bucketName: String = "",
)

data class PhotoAnalysis(
    val assetId: String,
    val stage1Excluded: Boolean,
    val exclusionReason: String? = null,
    val category: PhotoCategory,
    val dHash: Long,
    val sharpness: Double,
    val exposure: Double,
    val contrast: Double,
    val warmth: Double,
    val colorfulness: Double,
    val cropFit: Double,
    val aestheticScore: Double,
    val faceCount: Int = 0,
)

data class DuplicateCluster(
    val representativeId: String,
    val memberIds: List<String>,
)

data class PhotoEvent(
    val eventId: String,
    val title: String,
    val startTimeMs: Long,
    val endTimeMs: Long,
    val assetIds: List<String>,
    val centroid: GeoPoint? = null,
)

data class DraftSlide(
    val assetId: String,
    val contentUri: String,
    val role: String,
    val score: Double,
    val reason: String,
)

data class CarouselDraft(
    val draftId: String,
    val title: String,
    val aesthetic: AestheticType,
    val slides: List<DraftSlide>,
    val captions: List<String>,
    val musicSuggestions: List<String>,
    val approved: Boolean = false,
    val exportedToCollection: Boolean = false,
)

data class UserStyleConfig(
    val preferredAesthetics: List<AestheticType> = listOf(
        AestheticType.CINEMATIC_TRAVEL,
        AestheticType.CASUAL_PHOTO_DUMP,
        AestheticType.EDITORIAL,
    ),
    val photosPerPost: Int = 6,
    val dontRepeatLastPost: Boolean = true,
    val stripExifOnExport: Boolean = true,
    val processingMode: ProcessingMode = ProcessingMode.AUTOMATIC,
)
