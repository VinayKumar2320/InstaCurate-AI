package com.instacurate.app

import com.instacurate.app.engine.CurationEngine
import com.instacurate.app.model.*
import org.junit.Assert.*
import org.junit.Test

class CurationEngineTest {

    @Test
    fun stage1ExcludesScreenshotsAndSmallImages() {
        val ss = PhotoAssetRef("1", "u", "Screenshot_2026.png", "image/png", 1080, 2400, 1000, 1000L)
        assertEquals("screenshot", CurationEngine.evaluateStage1(ss))

        val tiny = PhotoAssetRef("2", "u", "IMG_1.jpg", "image/jpeg", 200, 200, 1000, 1000L)
        assertEquals("too_small", CurationEngine.evaluateStage1(tiny))

        val valid = PhotoAssetRef("3", "u", "IMG_2.jpg", "image/jpeg", 1200, 1500, 1000, 1000L)
        assertNull(CurationEngine.evaluateStage1(valid))
    }

    @Test
    fun generatesThreeDistinctDraftsWithoutRepeatingExported() {
        val assets = (1..12).map { i ->
            PhotoAssetRef("p$i", "content://p$i", "IMG_$i.jpg", "image/jpeg", 1200, 1500, 500_000, 1000L + i * 60_000L)
        }
        val analyses = assets.mapIndexed { idx, a ->
            a.id to PhotoAnalysis(
                assetId = a.id,
                stage1Excluded = false,
                category = PhotoCategory.entries[idx % PhotoCategory.entries.size],
                dHash = (idx.toLong() + 1L) * 0x0F0F0F0F0F0F0F0FL,
                sharpness = 0.85,
                exposure = 0.8,
                contrast = 0.7,
                warmth = 0.1,
                colorfulness = 0.6,
                cropFit = 0.9,
                aestheticScore = 0.82,
            )
        }.toMap()

        val drafts = CurationEngine.generateThreeDrafts(
            assets,
            analyses,
            emptyList(),
            UserStyleConfig(photosPerPost = 4),
            excludedExportedIds = setOf("p1"),
        )
        assertEquals(3, drafts.size)
        drafts.forEach { d ->
            assertEquals(4, d.slides.size)
            assertFalse(d.slides.any { it.assetId == "p1" })
        }
    }

    @Test
    fun updatesPreferenceWeightsWithinBounds() {
        var weights = UserPreferenceWeights()
        repeat(20) {
            weights = CurationEngine.applyPreferenceFeedback(
                weights,
                category = PhotoCategory.LANDSCAPE,
                aesthetic = AestheticType.CINEMATIC_TRAVEL,
                positive = true,
            )
        }
        assertTrue((weights.categoryAffinities[PhotoCategory.LANDSCAPE] ?: 0.0) <= 0.35)
        assertTrue((weights.categoryAffinities[PhotoCategory.LANDSCAPE] ?: 0.0) > 0.0)
        assertEquals(20, weights.totalFeedbackCount)
    }
}
