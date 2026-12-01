package com.instacurate.app.data

import android.content.Context
import com.instacurate.app.model.*
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

object PreferenceStore {
    private const val PREF_NAME = "instacurate_prefs"

    fun loadStyleConfig(context: Context): UserStyleConfig {
        val sp = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
        val rawAes = sp.getString("aesthetics", null)
        val aesthetics = if (rawAes != null) {
            rawAes.split(",").mapNotNull { name ->
                AestheticType.entries.firstOrNull { it.name == name }
            }.ifEmpty { UserStyleConfig().preferredAesthetics }
        } else UserStyleConfig().preferredAesthetics

        val modeName = sp.getString("processing_mode", ProcessingMode.AUTOMATIC.name)
        val mode = ProcessingMode.entries.firstOrNull { it.name == modeName } ?: ProcessingMode.AUTOMATIC

        return UserStyleConfig(
            preferredAesthetics = aesthetics,
            photosPerPost = sp.getInt("photos_per_post", 6),
            dontRepeatLastPost = sp.getBoolean("dont_repeat_last", true),
            personalizationEnabled = sp.getBoolean("personalization_enabled", true),
            stripExifOnExport = sp.getBoolean("strip_exif", true),
            processingMode = mode,
            neuralVisionEnabled = sp.getBoolean("neural_vision", false),
        )
    }

    fun saveStyleConfig(context: Context, cfg: UserStyleConfig) {
        context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE).edit()
            .putString("aesthetics", cfg.preferredAesthetics.joinToString(",") { it.name })
            .putInt("photos_per_post", cfg.photosPerPost)
            .putBoolean("dont_repeat_last", cfg.dontRepeatLastPost)
            .putBoolean("personalization_enabled", cfg.personalizationEnabled)
            .putBoolean("strip_exif", cfg.stripExifOnExport)
            .putString("processing_mode", cfg.processingMode.name)
            .putBoolean("neural_vision", cfg.neuralVisionEnabled)
            .apply()
    }

    fun loadWeights(context: Context): UserPreferenceWeights {
        val raw = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE).getString("weights_json", null)
            ?: return UserPreferenceWeights()
        return try {
            val obj = JSONObject(raw)
            val catObj = obj.optJSONObject("categories") ?: JSONObject()
            val cats = HashMap<PhotoCategory, Double>()
            catObj.keys().forEach { k ->
                PhotoCategory.entries.firstOrNull { it.name == k }?.let { cats[it] = catObj.getDouble(k) }
            }
            val aesObj = obj.optJSONObject("aesthetics") ?: JSONObject()
            val aes = HashMap<AestheticType, Double>()
            aesObj.keys().forEach { k ->
                AestheticType.entries.firstOrNull { it.name == k }?.let { aes[it] = aesObj.getDouble(k) }
            }
            UserPreferenceWeights(cats, aes, obj.optInt("count", 0))
        } catch (_: Exception) {
            UserPreferenceWeights()
        }
    }

    fun saveWeights(context: Context, weights: UserPreferenceWeights) {
        val obj = JSONObject()
        val catObj = JSONObject()
        weights.categoryAffinities.forEach { (k, v) -> catObj.put(k.name, v) }
        val aesObj = JSONObject()
        weights.aestheticAffinities.forEach { (k, v) -> aesObj.put(k.name, v) }
        obj.put("categories", catObj)
        obj.put("aesthetics", aesObj)
        obj.put("count", weights.totalFeedbackCount)
        context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE).edit()
            .putString("weights_json", obj.toString())
            .apply()
    }

    fun resetWeights(context: Context): UserPreferenceWeights {
        val empty = UserPreferenceWeights()
        saveWeights(context, empty)
        return empty
    }

    fun loadExportedAssetIds(context: Context): Set<String> {
        val raw = context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)
            .getString("exported_ids_json", "[]") ?: "[]"
        val arr = JSONArray(raw)
        val out = HashSet<String>()
        for (i in 0 until arr.length()) out.add(arr.getString(i))
        return out
    }

    fun addExportedAssetIds(context: Context, ids: List<String>) {
        val current = loadExportedAssetIds(context).toMutableSet()
        current.addAll(ids)
        val arr = JSONArray(current.toList())
        context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE).edit()
            .putString("exported_ids_json", arr.toString())
            .apply()
    }
}

object ModelManager {
    const val MODEL_ID = "mobilenet_v3_small_int8"
    const val MODEL_FILENAME = "mobilenet_v3_small_int8.onnx"
    const val EXPECTED_SHA256 = "ad4a68661dd5d68b923f47cc33529dd75237a5168575cf401dfec84db40b9e10"
    const val MODEL_SIZE_BYTES = 5357948L

    fun modelFile(context: Context): File = File(File(context.filesDir, "models"), MODEL_FILENAME)

    fun isModelInstalled(context: Context): Boolean {
        val f = modelFile(context)
        return f.exists() && f.length() == MODEL_SIZE_BYTES
    }

    fun removeModel(context: Context): Boolean = modelFile(context).delete()

    fun downloadAndVerifyModel(context: Context, modelUrl: String): Result<File> {
        return try {
            val target = modelFile(context)
            target.parentFile?.mkdirs()
            val temp = File(target.parentFile, "$MODEL_FILENAME.tmp")
            val conn = (URL(modelUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15000
                readTimeout = 30000
            }
            conn.inputStream.use { input ->
                temp.outputStream().use { out -> input.copyTo(out) }
            }
            val digest = MessageDigest.getInstance("SHA-256")
            temp.inputStream().use { input ->
                val buf = ByteArray(16384)
                var r: Int
                while (input.read(buf).also { r = it } != -1) {
                    digest.update(buf, 0, r)
                }
            }
            val hex = digest.digest().joinToString("") { "%02x".format(it) }
            if (!hex.equals(EXPECTED_SHA256, ignoreCase = true)) {
                temp.delete()
                return Result.failure(SecurityException("SHA-256 mismatch: $hex"))
            }
            if (target.exists()) target.delete()
            temp.renameTo(target)
            Result.success(target)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }
}
