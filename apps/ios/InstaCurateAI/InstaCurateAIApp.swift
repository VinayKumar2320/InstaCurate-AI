import SwiftUI

@main
struct InstaCurateAIApp: App {
    init() {
        BackgroundCurationManager.shared.registerTask()
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
