import SwiftUI
import Photos
import UIKit

struct ShareSheet: UIViewControllerRepresentable {
    let activityItems: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: activityItems, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

struct ContentView: View {
    @StateObject private var library = PhotoLibraryManager()
    private let engine = VisionCurationEngine()

    @State private var activeTab = 0
    @State private var assets: [PhotoAssetRef] = []
    @State private var analyses: [String: PhotoAnalysis] = [:]
    @State private var clusters: [DuplicateCluster] = []
    @State private var events: [PhotoEvent] = []
    @State private var drafts: [CarouselDraft] = []
    @State private var selectedDraftIndex = 0
    @State private var styleProfile = IOSLocalStore.loadProfile()
    @State private var prefWeights = IOSLocalStore.loadWeights()
    @State private var exportedIds = IOSLocalStore.loadExportedIds()
    @State private var isAnalyzing = false
    @State private var progressFraction = 0.0
    @State private var shareImages: [UIImage] = []
    @State private var showShareSheet = false

    var body: some View {
        TabView(selection: $activeTab) {
            NavigationStack {
                VStack(alignment: .leading, spacing: 16) {
                    Text("Take the memories. Let AI curate the story.")
                        .font(.title2.bold())
                    Text("On-device PhotoKit + Apple Vision + Core Image curation. Originals stay untouched; nothing is uploaded.")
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

                    Text("Analyzed: \(assets.count) · Duplicates: \(clusters.count) · Events: \(events.count) · Drafts: \(drafts.count)")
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
            .tag(0)

            NavigationStack {
                List(events) { ev in
                    VStack(alignment: .leading, spacing: 6) {
                        Text(ev.title).font(.headline)
                        Text("\(ev.assetIds.count) photos").font(.caption).foregroundStyle(.secondary)
                        Button("Curate This Event") {
                            let evAssets = assets.filter { ev.assetIds.contains($0.id) }
                            drafts = engine.generateThreeDrafts(
                                assets: evAssets,
                                analyses: analyses,
                                clusters: clusters,
                                profile: styleProfile,
                                excludedExportedIds: exportedIds
                            )
                            selectedDraftIndex = 0
                            activeTab = 2
                        }
                        .buttonStyle(.bordered)
                    }
                    .padding(.vertical, 4)
                }
                .navigationTitle("Memories")
            }
            .tabItem { Label("Memories", systemImage: "photo.on.rectangle") }
            .tag(1)

            NavigationStack {
                if drafts.isEmpty {
                    ContentUnavailableView(
                        "No Drafts Yet",
                        systemImage: "square.stack",
                        description: Text("Curate recent photos on the Home tab to generate three distinct drafts.")
                    )
                } else {
                    let idx = min(selectedDraftIndex, drafts.count - 1)
                    List {
                        Picker("Select Draft", selection: $selectedDraftIndex) {
                            ForEach(drafts.indices, id: \.self) { i in
                                Text("Draft \(Character(UnicodeScalar(65 + i)!)): \(drafts[i].title)").tag(i)
                            }
                        }
                        .pickerStyle(.segmented)

                        Section("Caption & Music") {
                            TextEditor(text: Binding(
                                get: {
                                    let d = drafts[idx]
                                    return d.customCaption.isEmpty ? (d.captions.first ?? "") : d.customCaption
                                },
                                set: { drafts[idx].customCaption = $0 }
                            ))
                            .frame(minHeight: 72)

                            Button("Copy Caption") {
                                let text = drafts[idx].customCaption.isEmpty ? (drafts[idx].captions.first ?? "") : drafts[idx].customCaption
                                UIPasteboard.general.string = text
                                library.statusMessage = "Caption copied to clipboard."
                            }

                            if let track = drafts[idx].musicSuggestions.first {
                                Text("Music suggestion: \(track)")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }

                        Section("Carousel Order (\(drafts[idx].slides.count) slides)") {
                            ForEach(drafts[idx].slides.indices, id: \.self) { sIdx in
                                let slide = drafts[idx].slides[sIdx]
                                HStack {
                                    VStack(alignment: .leading) {
                                        Text("#\(sIdx + 1) \(slide.role)").font(.headline)
                                        Text(slide.reason).font(.caption).foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    if sIdx > 0 {
                                        Button("↑") {
                                            drafts[idx].slides.swapAt(sIdx, sIdx - 1)
                                            drafts[idx].slides[0].role = "cover"
                                        }
                                        .buttonStyle(.bordered)
                                    }
                                    if drafts[idx].slides.count > 1 {
                                        Button("Drop") {
                                            let removedId = slide.assetId
                                            if let cat = analyses[removedId]?.category.rawValue {
                                                prefWeights.categoryAffinities[cat, default: 0] = max(-0.35, prefWeights.categoryAffinities[cat, default: 0] - 0.05)
                                                prefWeights.totalFeedbackCount += 1
                                                IOSLocalStore.saveWeights(prefWeights)
                                            }
                                            drafts[idx].slides.remove(at: sIdx)
                                        }
                                        .buttonStyle(.bordered)
                                    }
                                }
                            }
                        }

                        Section("Next Insta Post & Handoff") {
                            Button(drafts[idx].approved ? "Saved to Next Insta Post" : "Approve & Save to Next Insta Post") {
                                Task {
                                    let ids = drafts[idx].slides.map(\.assetId)
                                    _ = try? await library.saveToNextInstaPostAlbum(assetIdentifiers: ids)
                                    IOSLocalStore.addExportedIds(ids)
                                    exportedIds = IOSLocalStore.loadExportedIds()
                                    prefWeights.aestheticAffinities[drafts[idx].aesthetic.rawValue, default: 0] = min(
                                        0.35,
                                        prefWeights.aestheticAffinities[drafts[idx].aesthetic.rawValue, default: 0] + 0.06
                                    )
                                    prefWeights.totalFeedbackCount += 1
                                    IOSLocalStore.saveWeights(prefWeights)
                                    drafts[idx].approved = true
                                }
                            }
                            .buttonStyle(.borderedProminent)

                            Button("Prepare Share Sheet Handoff") {
                                Task {
                                    var imgs: [UIImage] = []
                                    for slide in drafts[idx].slides {
                                        if let img = await library.loadThumbnail(localIdentifier: slide.assetId, targetSize: CGSize(width: 1080, height: 1350)) {
                                            imgs.append(engine.applyCinematicCoreImagePreview(to: img, preset: drafts[idx].aesthetic))
                                        }
                                    }
                                    shareImages = imgs
                                    showShareSheet = !imgs.isEmpty
                                }
                            }
                        }
                    }
                    .navigationTitle("Drafts")
                    .sheet(isPresented: $showShareSheet) {
                        ShareSheet(activityItems: shareImages)
                    }
                }
            }
            .tabItem { Label("Drafts", systemImage: "square.stack") }
            .tag(2)

            NavigationStack {
                Form {
                    Section("Curation Preferences") {
                        Stepper("Photos per post: \(styleProfile.photosPerPost)", value: $styleProfile.photosPerPost, in: 2...15)
                        Toggle("Personalization (\(prefWeights.totalFeedbackCount) signals)", isOn: $styleProfile.personalizationEnabled)
                        Button("Reset Learned Weights") {
                            prefWeights = UserPreferenceWeights()
                            IOSLocalStore.saveWeights(prefWeights)
                            library.statusMessage = "Learned aesthetic weights reset."
                        }
                    }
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
                .onChange(of: styleProfile.photosPerPost) { _, _ in IOSLocalStore.saveProfile(styleProfile) }
                .onChange(of: styleProfile.dontRepeatLastPost) { _, _ in IOSLocalStore.saveProfile(styleProfile) }
                .onChange(of: styleProfile.personalizationEnabled) { _, _ in IOSLocalStore.saveProfile(styleProfile) }
                .onChange(of: styleProfile.processingMode) { _, _ in IOSLocalStore.saveProfile(styleProfile) }
                .navigationTitle("Settings")
            }
            .tabItem { Label("Profile", systemImage: "person.crop.circle") }
            .tag(3)
        }
    }

    private func runLocalCuration() async {
        let status = await library.requestAuthorization()
        guard status == .authorized || status == .limited else {
            library.statusMessage = "Photo permission denied. Enable access in iOS Settings."
            return
        }
        await BackgroundCurationManager.shared.requestNotificationPermission()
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
        let generatedDrafts = engine.generateThreeDrafts(
            assets: fetched,
            analyses: resMap,
            clusters: dupClusters,
            profile: styleProfile,
            excludedExportedIds: exportedIds
        )

        assets = fetched
        analyses = resMap
        clusters = dupClusters
        events = foundEvents
        drafts = generatedDrafts
        selectedDraftIndex = 0
        isAnalyzing = false
        library.statusMessage = "Ready: \(generatedDrafts.count) drafts generated from \(fetched.count) photos."
        if !generatedDrafts.isEmpty { activeTab = 2 }
    }
}
