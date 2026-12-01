import SwiftUI
import Photos

struct ContentView: View {
    @StateObject private var library = PhotoLibraryManager()
    private let engine = VisionCurationEngine()

    @State private var assets: [PhotoAssetRef] = []
    @State private var analyses: [String: PhotoAnalysis] = [:]
    @State private var clusters: [DuplicateCluster] = []
    @State private var events: [PhotoEvent] = []
    @State private var drafts: [CarouselDraft] = []
    @State private var styleProfile = UserStyleProfile()
    @State private var isAnalyzing = false
    @State private var progressFraction = 0.0

    var body: some View {
        TabView {
            NavigationStack {
                VStack(alignment: .leading, spacing: 16) {
                    Text("Take the memories. Let AI curate the story.")
                        .font(.title2.bold())
                    Text("On-device PhotoKit + Apple Vision curation. Originals stay untouched; nothing is uploaded.")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)

                    if isAnalyzing {
                        ProgressView(value: progressFraction)
                        Text("Analyzing locally with Apple Vision...").font(.caption)
                    }

                    Button("Grant Photo Access & Curate Recent Photos") {
                        Task { await runLocalCuration() }
                    }
                    .buttonStyle(.borderedProminent)

                    Text("Analyzed: \(assets.count) · Duplicates: \(clusters.count) · Drafts: \(drafts.count)")
                        .font(.footnote)
                        .foregroundStyle(.secondary)

                    Text(library.statusMessage)
                        .font(.footnote)
                        .padding(10)
                        .background(Color(.secondarySystemBackground))
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                    Spacer()
                }
                .padding()
                .navigationTitle("InstaCurate AI")
            }
            .tabItem { Label("Home", systemImage: "sparkles") }

            NavigationStack {
                List(events) { ev in
                    VStack(alignment: .leading) {
                        Text(ev.title).font(.headline)
                        Text("\(ev.assetIds.count) photos").font(.caption).foregroundStyle(.secondary)
                    }
                }
                .navigationTitle("Memories")
            }
            .tabItem { Label("Memories", systemImage: "photo.on.rectangle") }

            NavigationStack {
                List($drafts) { $draft in
                    VStack(alignment: .leading, spacing: 8) {
                        Text(draft.title).font(.headline)
                        Text("\(draft.slides.count) slides · \(draft.captions.first ?? "")")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                        Button(draft.approved ? "Saved to Next Insta Post" : "Approve & Save to Next Insta Post") {
                            Task {
                                _ = try? await library.saveToNextInstaPostAlbum(assetIdentifiers: draft.slides.map(\.assetId))
                                draft.approved = true
                            }
                        }
                        .buttonStyle(.borderedProminent)
                    }
                    .padding(.vertical, 4)
                }
                .navigationTitle("Drafts")
            }
            .tabItem { Label("Drafts", systemImage: "square.stack") }

            NavigationStack {
                Form {
                    Section("Background Processing (BGTaskScheduler)") {
                        Picker("Mode", selection: $styleProfile.processingMode) {
                            ForEach(ProcessingMode.allCases) { m in
                                Text(m.rawValue).tag(m)
                            }
                        }
                        Button("Schedule Background Indexing") {
                            BackgroundCurationManager.shared.scheduleBackgroundCuration(mode: styleProfile.processingMode)
                            library.statusMessage = "Scheduled BGProcessingTask (\(styleProfile.processingMode.rawValue))."
                        }
                    }
                    Section("Privacy") {
                        Toggle("Don't repeat my last post", isOn: $styleProfile.dontRepeatLastPost)
                        Toggle("Strip EXIF metadata on export", isOn: $styleProfile.stripExifOnExport)
                    }
                }
                .navigationTitle("Settings")
            }
            .tabItem { Label("Profile", systemImage: "person.crop.circle") }
        }
    }

    private func runLocalCuration() async {
        let status = await library.requestAuthorization()
        guard status == .authorized || status == .limited else {
            library.statusMessage = "Photo permission denied. Enable access in iOS Settings."
            return
        }
        isAnalyzing = true
        progressFraction = 0
        let fetched = library.fetchRecentAssets(limit: 100)
        var resMap: [String: PhotoAnalysis] = [:]

        for (idx, asset) in fetched.enumerated() {
            if let img = await library.loadThumbnail(localIdentifier: asset.id) {
                resMap[asset.id] = await engine.analyze(asset: asset, image: img)
            }
            progressFraction = Double(idx + 1) / Double(max(1, fetched.count))
        }

        let dupClusters = engine.detectDuplicates(assets: fetched, analyses: resMap)
        let foundEvents = engine.discoverEvents(assets: fetched, analyses: resMap)
        let generatedDrafts = engine.generateThreeDrafts(assets: fetched, analyses: resMap, clusters: dupClusters, profile: styleProfile)

        assets = fetched
        analyses = resMap
        clusters = dupClusters
        events = foundEvents
        drafts = generatedDrafts
        isAnalyzing = false
        library.statusMessage = "Ready: \(generatedDrafts.count) drafts generated from \(fetched.count) photos."
    }
}
