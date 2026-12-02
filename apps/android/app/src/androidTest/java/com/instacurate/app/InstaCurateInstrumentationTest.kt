package com.instacurate.app

import android.content.ContentValues
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Build
import android.provider.MediaStore
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.testing.WorkManagerTestInitHelper
import com.instacurate.app.data.MediaRepository
import com.instacurate.app.data.ModelManager
import com.instacurate.app.data.PreferenceStore
import com.instacurate.app.engine.CurationEngine
import com.instacurate.app.model.*
import com.instacurate.app.worker.CurationWorker
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class InstaCurateInstrumentationTest {

    private val ctx get() = InstrumentationRegistry.getInstrumentation().targetContext
    private val createdUris = mutableListOf<android.net.Uri>()

    @Before
    fun setUp() {
        PreferenceStore.resetWeights(ctx)
        WorkManagerTestInitHelper.initializeTestWorkManager(ctx)
    }

    @After
    fun tearDown() {
        createdUris.forEach { uri ->
            runCatching { ctx.contentResolver.delete(uri, null, null) }
        }
        createdUris.clear()
        PreferenceStore.resetWeights(ctx)
    }

    private fun makeTestBitmap(w: Int = 640, h: Int = 800, textured: Boolean = true): Bitmap {
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        canvas.drawColor(Color.rgb(30, 80, 140))
        if (textured) {
            val p = Paint()
            p.color = Color.rgb(245, 195, 110)
            canvas.drawCircle(w * 0.5f, h * 0.35f, w * 0.22f, p)
            p.color = Color.rgb(40, 140, 80)
            for (x in 0 until w step 16) {
                canvas.drawRect(x.toFloat(), h * 0.6f, (x + 8).toFloat(), h.toFloat(), p)
            }
        }
        return bmp
    }

    @Test
    fun analyzeBitmapEvaluatesQualityAndStage1() {
        val sharpBmp = makeTestBitmap(800, 1000, textured = true)
        val asset = PhotoAssetRef(
            id = "inst_1",
            contentUri = "content://test/1",
            displayName = "IMG_20260710_183000.png",
            mimeType = "image/png",
            width = 800,
            height = 1000,
            sizeBytes = 420_000,
            createdAtMs = 1_780_000_000_000L,
        )
        val res = CurationEngine.analyzeBitmap(asset, sharpBmp)
        sharpBmp.recycle()

        assertFalse(res.stage1Excluded)
        assertTrue(res.sharpness > 0.1)
        assertTrue(res.aestheticScore in 0.0..1.0)
    }

    @Test
    fun preferenceStorePersistsConfigWeightsAndExportedIds() {
        val cfg = UserStyleConfig(
            preferredAesthetics = listOf(AestheticType.EDITORIAL, AestheticType.MOODY),
            photosPerPost = 5,
            dontRepeatLastPost = true,
            personalizationEnabled = true,
            stripExifOnExport = true,
            processingMode = ProcessingMode.CHARGING_ONLY,
            neuralVisionEnabled = true,
        )
        PreferenceStore.saveStyleConfig(ctx, cfg)
        val loaded = PreferenceStore.loadStyleConfig(ctx)
        assertEquals(listOf(AestheticType.EDITORIAL, AestheticType.MOODY), loaded.preferredAesthetics)
        assertEquals(5, loaded.photosPerPost)
        assertEquals(ProcessingMode.CHARGING_ONLY, loaded.processingMode)

        val w = CurationEngine.applyPreferenceFeedback(
            UserPreferenceWeights(),
            PhotoCategory.FOOD,
            AestheticType.EDITORIAL,
            positive = true,
        )
        PreferenceStore.saveWeights(ctx, w)
        val loadedWeights = PreferenceStore.loadWeights(ctx)
        assertEquals(1, loadedWeights.totalFeedbackCount)
        assertTrue((loadedWeights.categoryAffinities[PhotoCategory.FOOD] ?: 0.0) > 0.0)

        PreferenceStore.addExportedAssetIds(ctx, listOf("exp_inst_1", "exp_inst_2"))
        val exported = PreferenceStore.loadExportedAssetIds(ctx)
        assertTrue(exported.contains("exp_inst_1"))
        assertTrue(exported.contains("exp_inst_2"))

        assertFalse(ModelManager.isModelInstalled(ctx))
    }

    @Test
    fun mediaRepositoryExportsNonDestructiveNextInstaPostCollection() {
        val origBmp = makeTestBitmap(480, 600, textured = true)
        val presetBmp = MediaRepository.applyPresetToBitmap(origBmp, EditingPreset.WARM)
        assertEquals(origBmp.width, presetBmp.width)
        assertEquals(origBmp.height, presetBmp.height)
        presetBmp.recycle()

        val sourceValues = ContentValues().apply {
            put(MediaStore.Images.Media.DISPLAY_NAME, "instacurate_src_test.jpg")
            put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/InstaCurateTestSrc")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
        }
        val srcUri = ctx.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, sourceValues)
        assertNotNull(srcUri)
        createdUris.add(srcUri!!)
        ctx.contentResolver.openOutputStream(srcUri)?.use { out ->
            origBmp.compress(Bitmap.CompressFormat.JPEG, 90, out)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            sourceValues.clear()
            sourceValues.put(MediaStore.Images.Media.IS_PENDING, 0)
            ctx.contentResolver.update(srcUri, sourceValues, null, null)
        }
        origBmp.recycle()

        val exported = MediaRepository.exportToNextInstaPostCollection(
            ctx,
            listOf(srcUri.toString()),
            EditingPreset.CINEMATIC,
        )
        createdUris.addAll(exported)
        assertEquals(1, exported.size)
        assertNotEquals(srcUri, exported[0])
    }

    @Test
    fun workManagerSchedulesPeriodicCurationWorker() {
        CurationWorker.schedule(ctx, ProcessingMode.AUTOMATIC)
        val infos = WorkManager.getInstance(ctx)
            .getWorkInfosForUniqueWork("instacurate_background_curation")
            .get()
        assertFalse(infos.isEmpty())
        assertEquals(WorkInfo.State.ENQUEUED, infos.first().state)
    }
}
