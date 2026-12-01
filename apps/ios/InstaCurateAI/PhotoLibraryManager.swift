import Foundation
import Photos
import UIKit

@MainActor
final class PhotoLibraryManager: ObservableObject {
    @Published var authorizationStatus: PHAuthorizationStatus = PHPhotoLibrary.authorizationStatus(for: .readWrite)
    @Published var statusMessage: String = "Ready for on-device photo discovery."

    func requestAuthorization() async -> PHAuthorizationStatus {
        let status = await PHPhotoLibrary.requestAuthorization(for: .readWrite)
        authorizationStatus = status
        return status
    }

    func fetchRecentAssets(limit: Int = 250) -> [PhotoAssetRef] {
        let opts = PHFetchOptions()
        opts.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
        opts.fetchLimit = limit
        let fetched = PHAsset.fetchAssets(with: .image, options: opts)

        var items: [PhotoAssetRef] = []
        items.reserveCapacity(fetched.count)
        fetched.enumerateObjects { asset, _, _ in
            let isScreenshot = asset.mediaSubtypes.contains(.photoScreenshot)
            let name = PHAssetResource.assetResources(for: asset).first?.originalFilename ?? "IMG_\(items.count).jpg"
            items.append(
                PhotoAssetRef(
                    id: asset.localIdentifier,
                    fileName: name,
                    width: asset.pixelWidth,
                    height: asset.pixelHeight,
                    createdAt: asset.creationDate ?? Date(),
                    isFavorite: asset.isFavorite,
                    burstIdentifier: asset.burstIdentifier,
                    latitude: asset.location?.coordinate.latitude,
                    longitude: asset.location?.coordinate.longitude,
                    isScreenshot: isScreenshot
                )
            )
        }
        return items
    }

    func loadThumbnail(localIdentifier: String, targetSize: CGSize = CGSize(width: 256, height: 256)) async -> UIImage? {
        let fetched = PHAsset.fetchAssets(withLocalIdentifiers: [localIdentifier], options: nil)
        guard let asset = fetched.firstObject else { return nil }

        return await withCheckedContinuation { continuation in
            let options = PHImageRequestOptions()
            options.deliveryMode = .highQualityFormat
            options.resizeMode = .fast
            options.isNetworkAccessAllowed = false // Avoid forced iCloud full-library downloads
            options.isSynchronous = false

            var resumed = false
            PHImageManager.default().requestImage(
                for: asset,
                targetSize: targetSize,
                contentMode: .aspectFill,
                options: options
            ) { image, _ in
                if !resumed {
                    resumed = true
                    continuation.resume(returning: image)
                }
            }
        }
    }

    /// Creates or locates the "Next Insta Post" album in Apple Photos using existing PHAssets
    /// without duplicating original library files when no edits are baked.
    func saveToNextInstaPostAlbum(assetIdentifiers: [String]) async throws -> Int {
        let fetchedAssets = PHAsset.fetchAssets(withLocalIdentifiers: assetIdentifiers, options: nil)
        guard fetchedAssets.count > 0 else { return 0 }

        let albumTitle = "Next Insta Post"
        let fetchOptions = PHFetchOptions()
        fetchOptions.predicate = NSPredicate(format: "title = %@", albumTitle)
        let existingAlbum = PHAssetCollection.fetchAssetCollections(with: .album, subtype: .any, options: fetchOptions).firstObject

        try await PHPhotoLibrary.shared().performChanges {
            if let album = existingAlbum {
                let addReq = PHAssetCollectionChangeRequest(for: album)
                addReq?.addAssets(fetchedAssets)
            } else {
                let createReq = PHAssetCollectionChangeRequest.creationRequestForAssetCollection(withTitle: albumTitle)
                createReq.addAssets(fetchedAssets)
            }
        }
        statusMessage = "Added \(fetchedAssets.count) curated photos to Apple Photos album \"Next Insta Post\"."
        return fetchedAssets.count
    }
}
