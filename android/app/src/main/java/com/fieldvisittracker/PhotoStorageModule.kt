package com.fieldvisittracker

import android.net.Uri
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.UUID
import java.util.concurrent.Executors

/**
 * Copies captured/selected shop photos into the app's persistent internal
 * files directory (`filesDir/shop_photos`) so photos survive cache eviction
 * and application restarts.
 */
class PhotoStorageModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val ioExecutor = Executors.newSingleThreadExecutor()

  override fun getName(): String = "PhotoStorage"

  private fun getPhotosDir(): File {
    val dir = File(reactApplicationContext.filesDir, PHOTOS_DIR_NAME)
    if (!dir.exists()) {
      dir.mkdirs()
    }
    return dir
  }

  @ReactMethod
  fun persistPhoto(sourceUri: String, promise: Promise) {
    ioExecutor.execute {
      try {
        val photosDir = getPhotosDir()
        val parsed = Uri.parse(sourceUri)

        // If already persisted inside our shop_photos directory, return as-is.
        if (parsed.scheme == "file" && parsed.path != null) {
          val sourceFile = File(parsed.path!!)
          if (sourceFile.canonicalPath.startsWith(photosDir.canonicalPath) && sourceFile.exists()) {
            promise.resolve(Uri.fromFile(sourceFile).toString())
            return@execute
          }
        }

        val destFile = File(photosDir, "shop_photo_${UUID.randomUUID()}.jpg")
        val inputStream = when (parsed.scheme) {
          "content" -> reactApplicationContext.contentResolver.openInputStream(parsed)
          "file" -> parsed.path?.let { FileInputStream(File(it)) }
          null -> FileInputStream(File(sourceUri))
          else -> reactApplicationContext.contentResolver.openInputStream(parsed)
        }

        if (inputStream == null) {
          promise.reject("E_PHOTO_READ", "Unable to open selected photo stream.")
          return@execute
        }

        inputStream.use { input ->
          FileOutputStream(destFile).use { output ->
            input.copyTo(output)
          }
        }

        promise.resolve(Uri.fromFile(destFile).toString())
      } catch (e: Exception) {
        promise.reject("E_PHOTO_PERSIST", e.message ?: "Failed to save photo locally.", e)
      }
    }
  }

  @ReactMethod
  fun deletePhoto(uri: String, promise: Promise) {
    ioExecutor.execute {
      try {
        val photosDir = getPhotosDir()
        val parsed = Uri.parse(uri)
        val targetPath = parsed.path
        if (parsed.scheme == "file" && targetPath != null) {
          val targetFile = File(targetPath)
          if (targetFile.canonicalPath.startsWith(photosDir.canonicalPath) && targetFile.exists()) {
            targetFile.delete()
          }
        }
        promise.resolve(true)
      } catch (_: Exception) {
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun photoExists(uri: String, promise: Promise) {
    ioExecutor.execute {
      try {
        val parsed = Uri.parse(uri)
        if (parsed.scheme == "file" && parsed.path != null) {
          promise.resolve(File(parsed.path!!).exists())
        } else {
          promise.resolve(false)
        }
      } catch (_: Exception) {
        promise.resolve(false)
      }
    }
  }

  companion object {
    private const val PHOTOS_DIR_NAME = "shop_photos"
  }
}

