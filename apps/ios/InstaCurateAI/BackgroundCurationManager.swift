import Foundation
import BackgroundTasks
import UserNotifications

final class BackgroundCurationManager {
    static let taskIdentifier = "com.instacurate.app.curation"
    static let shared = BackgroundCurationManager()

    func registerTask() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: Self.taskIdentifier, using: nil) { task in
            guard let bgTask = task as? BGProcessingTask else {
                task.setTaskCompleted(success: false)
                return
            }
            self.handleProcessingTask(task: bgTask)
        }
    }

    func scheduleBackgroundCuration(mode: ProcessingMode) {
        let request = BGProcessingTaskRequest(identifier: Self.taskIdentifier)
        request.requiresNetworkConnectivity = false
        request.requiresExternalPower = (mode == .chargingOnly || mode == .automatic)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }

    private func handleProcessingTask(task: BGProcessingTask) {
        let workTask = Task {
            let manager = await PhotoLibraryManager()
            let engine = VisionCurationEngine()
            let assets = await manager.fetchRecentAssets(limit: 80)
            var analyzedCount = 0
            for asset in assets {
                if Task.isCancelled { break }
                if let img = await manager.loadThumbnail(localIdentifier: asset.id) {
                    _ = await engine.analyze(asset: asset, image: img)
                    analyzedCount += 1
                }
            }
            if analyzedCount > 0 && !Task.isCancelled {
                await sendDraftsReadyNotification(count: analyzedCount)
            }
            task.setTaskCompleted(success: !Task.isCancelled)
        }

        task.expirationHandler = {
            workTask.cancel()
        }
    }

    func requestNotificationPermission() async {
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
    }

    private func sendDraftsReadyNotification(count: Int) async {
        let content = UNMutableNotificationContent()
        content.title = "InstaCurate AI"
        content.body = "Analyzed \(count) new photos on-device. Three Instagram drafts are ready."
        content.sound = .default
        let req = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
        try? await UNUserNotificationCenter.current().add(req)
    }
}
