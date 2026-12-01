package com.instacurate.app.engine

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.graphics.Bitmap
import com.instacurate.app.model.*
import java.io.File
import java.nio.FloatBuffer
import kotlin.math.*

object CurationEngine {

    private var ortEnv: OrtEnvironment? = null
    private var ortSession: OrtSession? = null

    fun ensureOnnxSession(modelFile: File?): Boolean {
        if (modelFile == null || !modelFile.exists()) return false
        return try {
            if (ortEnv == null) ortEnv = OrtEnvironment.getEnvironment()
            if (ortSession == null) {
                ortSession = ortEnv!!.createSession(modelFile.absolutePath, OrtSession.SessionOptions())
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun mapImageNetClass(classIdx: Int): PhotoCategory? = when {
        classIdx in 923..969 -> PhotoCategory.FOOD
        classIdx in 970..980 -> PhotoCategory.LANDSCAPE
        classIdx in 981..998 || classIdx in 0..397 -> PhotoCategory.NATURE
        classIdx in listOf(409, 410, 425, 449, 460, 483, 497, 498, 536, 538, 663, 668, 698, 706, 718, 762, 833, 858, 900) ->
            PhotoCategory.ARCHITECTURE
        classIdx in listOf(470, 504, 530, 549, 605, 620, 732, 759, 809, 846, 892, 904) -> PhotoCategory.DETAIL
        else -> null
    }

    private fun runMobileNetInference(bitmap: Bitmap): PhotoCategory? {
        val env = ortEnv ?: return null
        val session = ortSession ?: return null
        return try {
            val resized = Bitmap.createScaledBitmap(bitmap, 224, 224, true)
            val pixels = IntArray(224 * 224)
            resized.getPixels(pixels, 0, 224, 0, 0, 224, 224)
            if (resized !== bitmap) resized.recycle()

            val plane = 224 * 224
            val floatBuf = FloatBuffer.allocate(3 * plane)
            val mean = floatArrayOf(0.485f, 0.456f, 0.406f)
            val std = floatArrayOf(0.229f, 0.224f, 0.225f)
            for (i in 0 until plane) {
                val p = pixels[i]
                floatBuf.put(i, (((p shr 16) and 0xFF) / 255f - mean[0]) / std[0])
                floatBuf.put(plane + i, (((p shr 8) and 0xFF) / 255f - mean[1]) / std[1])
                floatBuf.put(2 * plane + i, ((p and 0xFF) / 255f - mean[2]) / std[2])
            }
            floatBuf.rewind()
            val inputName = session.inputNames.first()
            OnnxTensor.createTensor(env, floatBuf, longArrayOf(1, 3, 224, 224)).use { tensor ->
                session.run(mapOf(inputName to tensor)).use { results ->
                    val logits = (results[0].value as Array<FloatArray>)[0]
                    var maxIdx = 0
                    var maxVal = Float.NEGATIVE_INFINITY
                    for (idx in logits.indices) {
                        if (logits[idx] > maxVal) {
                            maxVal = logits[idx]
                            maxIdx = idx
                        }
                    }
                    mapImageNetClass(maxIdx)
                }
            }
        } catch (_: Exception) {
            null
        }
    }

    private val screenshotRegex = Regex("^(screenshot|screen[_ -]?shot|captura)", RegexOption.IGNORE_CASE)
    private val documentRegex = Regex("^(scan|doc|receipt|invoice|ticket)", RegexOption.IGNORE_CASE)

    fun evaluateStage1(asset: PhotoAssetRef): String? {
        if (!asset.mimeType.startsWith("image/")) return "unsupported_media"
        if (asset.width > 0 && asset.height > 0) {
            val minDim = min(asset.width, asset.height)
            val maxDim = max(asset.width, asset.height)
            if (minDim < 320 || maxDim < 480) return "too_small"
        }
        if (screenshotRegex.containsMatchIn(asset.displayName) ||
            asset.bucketName.contains("screenshot", ignoreCase = true)
        ) {
            return "screenshot"
        }
        if (documentRegex.containsMatchIn(asset.displayName)) return "document_like"
        return null
    }

    fun analyzeBitmap(asset: PhotoAssetRef, bitmap: Bitmap): PhotoAnalysis {
        val exclusion = evaluateStage1(asset)
        if (exclusion != null) {
            return PhotoAnalysis(
                assetId = asset.id,
                stage1Excluded = true,
                exclusionReason = exclusion,
                category = PhotoCategory.DETAIL,
                dHash = 0L,
                sharpness = 0.0,
                exposure = 0.5,
                contrast = 0.3,
                warmth = 0.0,
                colorfulness = 0.2,
                cropFit = 0.5,
                aestheticScore = 0.1,
            )
        }

        val w = 96
        val h = 96
        val scaled = Bitmap.createScaledBitmap(bitmap, w, h, true)
        val pixels = IntArray(w * h)
        scaled.getPixels(pixels, 0, w, 0, 0, w, h)
        if (scaled !== bitmap) scaled.recycle()

        val luma = DoubleArray(w * h)
        var lumaSum = 0.0
        var warmSum = 0.0
        var rgSum = 0.0
        var rgSq = 0.0
        var skyCount = 0
        var greenCount = 0
        var skinCount = 0

        for (y in 0 until h) {
            for (x in 0 until w) {
                val p = pixels[y * w + x]
                val r = (p shr 16) and 0xFF
                val g = (p shr 8) and 0xFF
                val b = p and 0xFF
                val yLum = 0.299 * r + 0.587 * g + 0.114 * b
                luma[y * w + x] = yLum
                lumaSum += yLum
                warmSum += (r - b) / 255.0
                val rg = (r - g).toDouble()
                rgSum += rg
                rgSq += rg * rg
                if (y < h * 0.45 && b > r + 18 && b > g + 5 && yLum > 95) skyCount++
                if (g > r + 10 && g > b + 12 && yLum in 35.0..210.0) greenCount++
                if (r > 95 && g > 40 && b > 20 && r > g && r > b && abs(r - g) > 15 && r - b > 20) skinCount++
            }
        }

        val n = (w * h).toDouble()
        val meanLuma = lumaSum / n
        var varSum = 0.0
        for (v in luma) varSum += (v - meanLuma) * (v - meanLuma)
        val stdLuma = sqrt(varSum / n)

        var lapSum = 0.0
        var lapSq = 0.0
        var lapCnt = 0
        for (y in 1 until h - 1) {
            for (x in 1 until w - 1) {
                val idx = y * w + x
                val lap = luma[idx - 1] + luma[idx + 1] + luma[idx - w] + luma[idx + w] - 4.0 * luma[idx]
                lapSum += lap
                lapSq += lap * lap
                lapCnt++
            }
        }
        val lapMean = lapSum / max(1, lapCnt)
        val lapVar = max(0.0, lapSq / max(1, lapCnt) - lapMean * lapMean)
        val sharpness = (ln(1.0 + lapVar) / 7.2).coerceIn(0.0, 1.0)
        val exposure = (1.0 - abs(meanLuma / 255.0 - 0.48) * 1.9).coerceIn(0.0, 1.0)
        val contrast = (stdLuma / 70.0).coerceIn(0.0, 1.0)
        val warmth = (warmSum / n * 2.2).coerceIn(-1.0, 1.0)
        val rgStd = sqrt(max(0.0, rgSq / n - (rgSum / n).pow(2)))
        val colorfulness = (rgStd / 65.0).coerceIn(0.0, 1.0)

        val dHash = computeDHash(luma, w, h)
        val ratio = if (asset.height > 0) asset.width.toDouble() / asset.height else 1.0
        val cropFit = (1.0 - abs(ln(ratio / 0.8)) / 1.1).coerceIn(0.0, 1.0)

        val skinFrac = skinCount / n
        val skyFrac = skyCount / n
        val greenFrac = greenCount / n
        val (baselineCat, faces) = when {
            skinFrac > 0.22 && ratio > 1.05 -> PhotoCategory.GROUP_PHOTO to 3
            skinFrac > 0.11 -> PhotoCategory.SOLO_PORTRAIT to 1
            skyFrac > 0.16 && greenFrac > 0.12 -> PhotoCategory.LANDSCAPE to 0
            greenFrac > 0.26 -> PhotoCategory.NATURE to 0
            skyFrac > 0.14 && contrast > 0.5 -> PhotoCategory.ARCHITECTURE to 0
            meanLuma < 65.0 -> PhotoCategory.NIGHT to 0
            else -> PhotoCategory.CANDID_MOMENT to 0
        }

        val neuralCat = if (ortSession != null && faces == 0) runMobileNetInference(bitmap) else null
        val category = neuralCat ?: baselineCat

        val aestheticScore = (0.30 * exposure + 0.26 * contrast + 0.24 * sharpness + 0.20 * colorfulness).coerceIn(0.0, 1.0)
        return PhotoAnalysis(
            assetId = asset.id,
            stage1Excluded = false,
            category = category,
            dHash = dHash,
            sharpness = sharpness,
            exposure = exposure,
            contrast = contrast,
            warmth = warmth,
            colorfulness = colorfulness,
            cropFit = cropFit,
            aestheticScore = aestheticScore,
            faceCount = faces,
            modelSource = if (ortSession != null) "mobilenet_v3_int8" else "cv_baseline",
        )
    }

    fun computeDHash(luma: DoubleArray, w: Int, h: Int): Long {
        var hash = 0L
        var bit = 0
        for (y in 0 until 8) {
            val sy = (y * h) / 8
            for (x in 0 until 8) {
                val sx0 = (x * w) / 9
                val sx1 = ((x + 1) * w) / 9
                val left = luma[sy * w + sx0]
                val right = luma[sy * w + sx1]
                if (left > right) {
                    hash = hash or (1L shl bit)
                }
                bit++
            }
        }
        return hash
    }

    fun hammingDistance(a: Long, b: Long): Int = java.lang.Long.bitCount(a xor b)

    fun detectDuplicates(
        assets: List<PhotoAssetRef>,
        analyses: Map<String, PhotoAnalysis>,
        maxHamming: Int = 10,
    ): List<DuplicateCluster> {
        val active = assets.filter { analyses[it.id]?.stage1Excluded == false }
        if (active.size < 2) return emptyList()

        val parent = active.associate { it.id to it.id }.toMutableMap()
        fun find(id: String): String {
            var cur = id
            while (parent[cur] != cur) {
                cur = parent[cur] ?: cur
            }
            return cur
        }
        fun union(a: String, b: String) {
            val ra = find(a)
            val rb = find(b)
            if (ra != rb) parent[rb] = ra
        }

        // 4 x 16-bit band LSH
        val bands = Array(4) { HashMap<Int, MutableList<String>>() }
        for (asset in active) {
            val an = analyses[asset.id] ?: continue
            val candidates = HashSet<String>()
            for (b in 0 until 4) {
                val key = ((an.dHash ushr (b * 16)) and 0xFFFFL).toInt()
                val bucket = bands[b].getOrPut(key) { mutableListOf() }
                candidates.addAll(bucket)
                bucket.add(asset.id)
            }
            for (candId in candidates) {
                if (find(candId) == find(asset.id)) continue
                val candAn = analyses[candId] ?: continue
                if (hammingDistance(an.dHash, candAn.dHash) <= maxHamming) {
                    union(candId, asset.id)
                }
            }
        }

        return active.groupBy { find(it.id) }.values
            .filter { it.size >= 2 }
            .map { group ->
                val sorted = group.sortedByDescending {
                    val a = analyses[it.id]
                    if (a == null) 0.0 else 0.5 * a.aestheticScore + 0.35 * a.sharpness + 0.15 * a.exposure
                }
                DuplicateCluster(
                    representativeId = sorted.first().id,
                    memberIds = sorted.map { it.id },
                )
            }
    }

    fun haversineKm(a: GeoPoint, b: GeoPoint): Double {
        val r = 6371.0
        val dLat = Math.toRadians(b.latitude - a.latitude)
        val dLon = Math.toRadians(b.longitude - a.longitude)
        val h = sin(dLat / 2).pow(2) +
            cos(Math.toRadians(a.latitude)) * cos(Math.toRadians(b.latitude)) * sin(dLon / 2).pow(2)
        return 2 * r * asin(min(1.0, sqrt(h)))
    }

    fun discoverEvents(assets: List<PhotoAssetRef>, analyses: Map<String, PhotoAnalysis>): List<PhotoEvent> {
        val sorted = assets.filter { analyses[it.id]?.stage1Excluded == false }.sortedBy { it.createdAtMs }
        if (sorted.isEmpty()) return emptyList()

        val macroGapMs = 18L * 3600L * 1000L
        val groups = mutableListOf<MutableList<PhotoAssetRef>>()
        var current = mutableListOf<PhotoAssetRef>()
        var lastGeo: GeoPoint? = null

        for (asset in sorted) {
            if (current.isEmpty()) {
                current.add(asset)
                if (asset.location != null) lastGeo = asset.location
            } else {
                val timeJump = asset.createdAtMs - current.last().createdAtMs > macroGapMs
                val geoJump = asset.location != null && lastGeo != null && haversineKm(lastGeo, asset.location) > 40.0
                if (timeJump || geoJump) {
                    groups.add(current)
                    current = mutableListOf(asset)
                    lastGeo = asset.location
                } else {
                    current.add(asset)
                    if (asset.location != null) lastGeo = asset.location
                }
            }
        }
        if (current.isNotEmpty()) groups.add(current)

        return groups.mapIndexed { idx, g ->
            val located = g.mapNotNull { it.location }
            val centroid = if (located.isNotEmpty()) {
                GeoPoint(located.map { it.latitude }.average(), located.map { it.longitude }.average())
            } else null
            PhotoEvent(
                eventId = "evt_${g.first().createdAtMs}_$idx",
                title = if (g.last().createdAtMs - g.first().createdAtMs > 24 * 3600 * 1000L) {
                    "Trip Collection #${idx + 1}"
                } else {
                    "Moments #${idx + 1}"
                },
                startTimeMs = g.first().createdAtMs,
                endTimeMs = g.last().createdAtMs,
                assetIds = g.map { it.id },
                centroid = centroid,
            )
        }.reversed()
    }

    fun applyPreferenceFeedback(
        current: UserPreferenceWeights,
        category: PhotoCategory? = null,
        aesthetic: AestheticType? = null,
        positive: Boolean = true,
        enabled: Boolean = true,
    ): UserPreferenceWeights {
        if (!enabled) return current
        val delta = if (positive) 0.04 else -0.05
        val nextCats = current.categoryAffinities.toMutableMap()
        if (category != null) {
            nextCats[category] = ((nextCats[category] ?: 0.0) + delta).coerceIn(-0.35, 0.35)
        }
        val nextAes = current.aestheticAffinities.toMutableMap()
        if (aesthetic != null) {
            nextAes[aesthetic] = ((nextAes[aesthetic] ?: 0.0) + delta * 1.4).coerceIn(-0.35, 0.35)
        }
        return UserPreferenceWeights(nextCats, nextAes, current.totalFeedbackCount + 1)
    }

    fun scoreCandidate(
        an: PhotoAnalysis,
        aesthetic: AestheticType,
        weights: UserPreferenceWeights = UserPreferenceWeights(),
        personalizationEnabled: Boolean = true,
    ): Double {
        val hasFaces = an.faceCount > 0
        // Category-aware weight redistribution when no faces are present
        val wAesth = if (hasFaces) 0.25 else 0.3125
        val wSharp = if (hasFaces) 0.20 else 0.25
        val wExp = if (hasFaces) 0.18 else 0.225
        val wCrop = if (hasFaces) 0.17 else 0.2125
        val wFace = if (hasFaces) 0.20 else 0.0

        val aestheticBonus = when (aesthetic) {
            AestheticType.CINEMATIC_TRAVEL -> an.contrast * 0.5 + (0.5 + an.warmth * 0.5) * 0.5
            AestheticType.CASUAL_PHOTO_DUMP -> if (an.category == PhotoCategory.CANDID_MOMENT || an.category == PhotoCategory.FOOD) 0.9 else 0.65
            AestheticType.EDITORIAL -> an.contrast * 0.6 + an.sharpness * 0.4
            else -> an.aestheticScore
        }

        val prefBias = if (personalizationEnabled) {
            (weights.categoryAffinities[an.category] ?: 0.0) + (weights.aestheticAffinities[aesthetic] ?: 0.0)
        } else 0.0

        return (wAesth * aestheticBonus +
            wSharp * an.sharpness +
            wExp * an.exposure +
            wCrop * an.cropFit +
            wFace * 0.8 +
            prefBias * 0.25).coerceIn(0.0, 1.0)
    }

    fun generateThreeDrafts(
        assets: List<PhotoAssetRef>,
        analyses: Map<String, PhotoAnalysis>,
        clusters: List<DuplicateCluster>,
        config: UserStyleConfig,
        excludedExportedIds: Set<String> = emptySet(),
        weights: UserPreferenceWeights = UserPreferenceWeights(),
    ): List<CarouselDraft> {
        val nonBestDups = clusters.flatMap { it.memberIds.drop(1) }.toSet()
        val burstBests = clusters.map { it.representativeId }.toSet()
        val eligible = assets.filter {
            val an = analyses[it.id]
            an != null && !an.stage1Excluded && it.id !in nonBestDups &&
                !(config.dontRepeatLastPost && it.id in excludedExportedIds)
        }
        if (eligible.isEmpty()) return emptyList()

        val aesthetics = (config.preferredAesthetics + listOf(
            AestheticType.CINEMATIC_TRAVEL,
            AestheticType.CASUAL_PHOTO_DUMP,
            AestheticType.EDITORIAL,
        )).distinct().take(3)

        val usedCounts = HashMap<String, Int>()
        val drafts = mutableListOf<CarouselDraft>()

        for ((dIdx, aes) in aesthetics.withIndex()) {
            val remaining = eligible.toMutableList()
            val selected = mutableListOf<Pair<PhotoAssetRef, Double>>()
            val targetCount = min(config.photosPerPost, remaining.size)

            while (selected.size < targetCount && remaining.isNotEmpty()) {
                var bestAsset: PhotoAssetRef? = null
                var bestMmr = Double.NEGATIVE_INFINITY
                var bestRaw = 0.0

                for (cand in remaining) {
                    val an = analyses[cand.id] ?: continue
                    val raw = scoreCandidate(an, aes, weights, config.personalizationEnabled)
                    val maxSim = selected.maxOfOrNull { (s, _) ->
                        val sAn = analyses[s.id] ?: return@maxOfOrNull 0.0
                        1.0 - hammingDistance(an.dHash, sAn.dHash) / 64.0
                    } ?: 0.0
                    val crossPenalty = (usedCounts[cand.id] ?: 0) * 0.55
                    val mmr = 0.68 * raw - 0.32 * maxSim - crossPenalty
                    if (mmr > bestMmr) {
                        bestMmr = mmr
                        bestAsset = cand
                        bestRaw = raw
                    }
                }
                if (bestAsset == null) break
                remaining.remove(bestAsset)
                selected.add(bestAsset to bestRaw)
                usedCounts[bestAsset.id] = (usedCounts[bestAsset.id] ?: 0) + 1
            }

            val slides = selected.mapIndexed { idx, (asset, score) ->
                val role = when (idx) {
                    0 -> "cover"
                    selected.lastIndex -> "closing"
                    else -> analyses[asset.id]?.category?.name?.lowercase() ?: "moment"
                }
                val reason = if (asset.id in burstBests) {
                    "Strongest photograph from a burst"
                } else {
                    "Balanced lighting & ${aes.label.lowercase()} fit"
                }
                DraftSlide(asset.id, asset.contentUri, role, score, reason)
            }

            val captions = when (aes) {
                AestheticType.CINEMATIC_TRAVEL -> listOf(
                    "Started early, stayed for the late light, and kept the frames in between.",
                    "Golden hour on repeat.",
                    "Quiet corners and warm glass.",
                )
                AestheticType.CASUAL_PHOTO_DUMP -> listOf(
                    "A few favorites from the weekend.",
                    "My camera roll needed an editor.",
                    "good light & quiet streets",
                )
                else -> listOf(
                    "Still frames.",
                    "Clean lines and late afternoon.",
                    "Kept the best ones.",
                )
            }

            val music = listOf(
                "Sunset Lover — Petit Biscuit (Warm downtempo)",
                "Sunday Best — Surfaces (Sunny casual)",
                "Merry Christmas Mr. Lawrence — Ryuichi Sakamoto (Editorial)",
            )

            val defaultPreset = when (aes) {
                AestheticType.CINEMATIC_TRAVEL -> EditingPreset.CINEMATIC
                AestheticType.VINTAGE_FILM -> EditingPreset.VINTAGE_FILM
                AestheticType.EDITORIAL -> EditingPreset.EDITORIAL
                AestheticType.MINIMAL -> EditingPreset.MINIMAL
                AestheticType.MOODY -> EditingPreset.MOODY
                else -> EditingPreset.NATURAL
            }

            drafts.add(
                CarouselDraft(
                    draftId = "draft_${System.currentTimeMillis()}_$dIdx",
                    title = aes.label,
                    aesthetic = aes,
                    preset = defaultPreset,
                    slides = slides,
                    captions = captions,
                    musicSuggestions = music,
                )
            )
        }

        return drafts
    }
}
