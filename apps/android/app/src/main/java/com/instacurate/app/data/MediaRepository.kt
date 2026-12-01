package com.instacurate.app.data

import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.exifinterface.media.ExifInterface
import com.instacurate.app.model.GeoPoint
import com.instacurate.app.model.PhotoAssetRef
import java.io.InputStream

object MediaRepository {

    fun queryMediaStoreImages(context: Context, limit: Int = 250): List<PhotoAssetRef> {
        val result = mutableListOf<PhotoAssetRef>()
        val projection = arrayOf(
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.MIME_TYPE,
            MediaStore.Images.Media.WIDTH,
            MediaStore.Images.Media.HEIGHT,
            MediaStore.Images.Media.SIZE,
            MediaStore.Images.Media.DATE_TAKEN,
            MediaStore.Images.Media.DATE_ADDED,
            MediaStore.Images.Media.BUCKET_DISPLAY_NAME,
        )
        val sortOrder = "${MediaStore.Images.Media.DATE_ADDED} DESC"
        context.contentResolver.query(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            projection,
            null,
            null,
            sortOrder,
        )?.use { cursor ->
            val idCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
            val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
            val mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.MIME_TYPE)
            val wCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.WIDTH)
            val hCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.HEIGHT)
            val sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.SIZE)
            val takenCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_TAKEN)
            val addedCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED)
            val bucketCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.BUCKET_DISPLAY_NAME)

            while (cursor.moveToNext() && result.size < limit) {
                val id = cursor.getLong(idCol)
                val uri = Uri.withAppendedPath(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id.toString())
                val taken = cursor.getLong(takenCol)
                val added = cursor.getLong(addedCol) * 1000L
                result.add(
                    PhotoAssetRef(
                        id = "ms_$id",
                        contentUri = uri.toString(),
                        displayName = cursor.getString(nameCol) ?: "photo_$id.jpg",
                        mimeType = cursor.getString(mimeCol) ?: "image/jpeg",
                        width = cursor.getInt(wCol),
                        height = cursor.getInt(hCol),
                        sizeBytes = cursor.getLong(sizeCol),
                        createdAtMs = if (taken > 0) taken else added,
                        location = readExifLocation(context, uri),
                        bucketName = cursor.getString(bucketCol) ?: "",
                    )
                )
            }
        }
        return result
    }

    fun buildAssetFromPickerUri(context: Context, uri: Uri, idx: Int): PhotoAssetRef {
        var name = "picked_$idx.jpg"
        var size = 0L
        var mime = context.contentResolver.getType(uri) ?: "image/jpeg"
        context.contentResolver.query(uri, null, null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                val nIdx = c.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME)
                val sIdx = c.getColumnIndex(MediaStore.MediaColumns.SIZE)
                if (nIdx >= 0) name = c.getString(nIdx) ?: name
                if (sIdx >= 0) size = c.getLong(sIdx)
            }
        }
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
        return PhotoAssetRef(
            id = "pick_${uri.hashCode()}_$idx",
            contentUri = uri.toString(),
            displayName = name,
            mimeType = mime,
            width = opts.outWidth,
            height = opts.outHeight,
            sizeBytes = size,
            createdAtMs = System.currentTimeMillis() - idx * 60_000L,
            location = readExifLocation(context, uri),
        )
    }

    private fun readExifLocation(context: Context, uri: Uri): GeoPoint? {
        return try {
            context.contentResolver.openInputStream(uri)?.use { stream ->
                val exif = ExifInterface(stream)
                exif.latLong?.let { GeoPoint(it[0], it[1]) }
            }
        } catch (_: Exception) {
            null
        }
    }

    fun decodeSampledBitmap(context: Context, uriStr: String, reqSize: Int = 256): Bitmap? {
        val uri = Uri.parse(uriStr)
        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
        var inSample = 1
        while (opts.outWidth / inSample > reqSize * 2 && opts.outHeight / inSample > reqSize * 2) {
            inSample *= 2
        }
        val decodeOpts = BitmapFactory.Options().apply { inSampleSize = inSample }
        return context.contentResolver.openInputStream(uri)?.use { stream: InputStream ->
            BitmapFactory.decodeStream(stream, null, decodeOpts)
        }
    }

    fun applyPresetToBitmap(src: Bitmap, preset: com.instacurate.app.model.EditingPreset): Bitmap {
        if (preset == com.instacurate.app.model.EditingPreset.NATURAL) return src
        val out = Bitmap.createBitmap(src.width, src.height, Bitmap.Config.ARGB_8888)
        val canvas = android.graphics.Canvas(out)
        val paint = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
        val cm = android.graphics.ColorMatrix()
        when (preset) {
            com.instacurate.app.model.EditingPreset.CINEMATIC -> cm.setSaturation(0.92f)
            com.instacurate.app.model.EditingPreset.VINTAGE_FILM -> {
                cm.setSaturation(0.84f)
                val warm = android.graphics.ColorMatrix(floatArrayOf(
                    1.05f, 0f, 0f, 0f, 8f,
                    0f, 1.02f, 0f, 0f, 4f,
                    0f, 0f, 0.92f, 0f, 0f,
                    0f, 0f, 0f, 1f, 0f
                ))
                cm.postConcat(warm)
            }
            com.instacurate.app.model.EditingPreset.EDITORIAL -> cm.setSaturation(0.88f)
            com.instacurate.app.model.EditingPreset.MINIMAL -> cm.setSaturation(0.75f)
            com.instacurate.app.model.EditingPreset.WARM -> cm.set(floatArrayOf(
                1.08f, 0f, 0f, 0f, 10f,
                0f, 1.02f, 0f, 0f, 2f,
                0f, 0f, 0.9f, 0f, 0f,
                0f, 0f, 0f, 1f, 0f
            ))
            com.instacurate.app.model.EditingPreset.COOL -> cm.set(floatArrayOf(
                0.92f, 0f, 0f, 0f, 0f,
                0f, 1.0f, 0f, 0f, 2f,
                0f, 0f, 1.08f, 0f, 10f,
                0f, 0f, 0f, 1f, 0f
            ))
            com.instacurate.app.model.EditingPreset.MOODY -> cm.setSaturation(0.78f)
            com.instacurate.app.model.EditingPreset.NATURAL -> Unit
        }
        paint.colorFilter = android.graphics.ColorMatrixColorFilter(cm)
        canvas.drawBitmap(src, 0f, 0f, paint)
        return out
    }

    /**
     * Exports approved ordered carousel derivatives into MediaStore "Pictures/Next Insta Post"
     * without ever modifying or deleting original photographs. Re-encoding via Bitmap strips EXIF.
     */
    fun exportToNextInstaPostCollection(
        context: Context,
        slideUris: List<String>,
        preset: com.instacurate.app.model.EditingPreset = com.instacurate.app.model.EditingPreset.NATURAL,
    ): List<Uri> {
        val exported = mutableListOf<Uri>()
        slideUris.forEachIndexed { idx, uriStr ->
            val decoded = decodeSampledBitmap(context, uriStr, 1080) ?: return@forEachIndexed
            val bitmap = applyPresetToBitmap(decoded, preset)
            if (bitmap !== decoded) decoded.recycle()
            val num = (idx + 1).toString().padStart(2, '0')
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, "NextInstaPost_${num}_${System.currentTimeMillis()}.jpg")
                put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Next Insta Post")
                    put(MediaStore.Images.Media.IS_PENDING, 1)
                }
            }
            val destUri = context.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
            if (destUri != null) {
                context.contentResolver.openOutputStream(destUri)?.use { out ->
                    bitmap.compress(Bitmap.CompressFormat.JPEG, 92, out)
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    values.clear()
                    values.put(MediaStore.Images.Media.IS_PENDING, 0)
                    context.contentResolver.update(destUri, values, null, null)
                }
                exported.add(destUri)
            }
            bitmap.recycle()
        }
        return exported
    }

    fun launchShareSheet(context: Context, uris: List<Uri>, captionText: String) {
        if (uris.isEmpty()) return
        val intent = Intent(Intent.ACTION_SEND_MULTIPLE).apply {
            type = "image/jpeg"
            putParcelableArrayListExtra(Intent.EXTRA_STREAM, ArrayList(uris))
            putExtra(Intent.EXTRA_TEXT, captionText)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Share Next Insta Post to Instagram"))
    }
}
