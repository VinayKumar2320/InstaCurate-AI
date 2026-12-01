package com.instacurate.app.worker

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.*
import com.instacurate.app.data.MediaRepository
import com.instacurate.app.engine.CurationEngine
import com.instacurate.app.model.PhotoAnalysis
import com.instacurate.app.model.ProcessingMode
import java.util.concurrent.TimeUnit

class CurationWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val prefs = applicationContext.getSharedPreferences("instacurate_checkpoints", Context.MODE_PRIVATE)
        val indexedIds = prefs.getStringSet("indexed_ids", emptySet())?.toMutableSet() ?: mutableSetOf()

        val images = MediaRepository.queryMediaStoreImages(applicationContext, limit = 120)
        val pending = images.filter { it.id !in indexedIds }
        if (pending.isEmpty()) return Result.success()

        val analyses = HashMap<String, PhotoAnalysis>()
        pending.forEachIndexed { idx, asset ->
            if (isStopped) {
                prefs.edit().putStringSet("indexed_ids", indexedIds).apply()
                return Result.retry()
            }
            val bmp = MediaRepository.decodeSampledBitmap(applicationContext, asset.contentUri, 256)
            if (bmp != null) {
                analyses[asset.id] = CurationEngine.analyzeBitmap(asset, bmp)
                bmp.recycle()
                indexedIds.add(asset.id)
            }
            setProgress(workDataOf("processed" to (idx + 1), "total" to pending.size))
        }

        prefs.edit().putStringSet("indexed_ids", indexedIds).apply()
        if (analyses.isNotEmpty()) {
            postReadyNotification(analyses.size)
        }
        return Result.success()
    }

    private fun postReadyNotification(count: Int) {
        val nm = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channelId = "instacurate_drafts"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(
                NotificationChannel(channelId, "Curated Drafts", NotificationManager.IMPORTANCE_DEFAULT)
            )
        }
        val notif = NotificationCompat.Builder(applicationContext, channelId)
            .setSmallIcon(android.R.drawable.ic_menu_gallery)
            .setContentTitle("InstaCurate AI")
            .setContentText("Analyzed $count new photos locally. Your drafts are ready.")
            .setAutoCancel(true)
            .build()
        nm.notify(1001, notif)
    }

    companion object {
        private const val WORK_NAME = "instacurate_background_curation"

        fun schedule(context: Context, mode: ProcessingMode) {
            val constraints = Constraints.Builder()
                .setRequiresBatteryNotLow(mode == ProcessingMode.AUTOMATIC || mode == ProcessingMode.BATTERY_SAVER)
                .setRequiresCharging(mode == ProcessingMode.CHARGING_ONLY)
                .setRequiresStorageNotLow(true)
                .build()

            val request = PeriodicWorkRequestBuilder<CurationWorker>(6, TimeUnit.HOURS)
                .setConstraints(constraints)
                .build()

            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.UPDATE,
                request,
            )
        }
    }
}
