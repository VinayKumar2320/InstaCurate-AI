package com.instacurate.app

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.instacurate.app.data.MediaRepository
import com.instacurate.app.data.ModelManager
import com.instacurate.app.data.PreferenceStore
import com.instacurate.app.engine.CurationEngine
import com.instacurate.app.model.*
import com.instacurate.app.worker.CurationWorker
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                InstaCurateAndroidApp()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun InstaCurateAndroidApp() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var activeTab by remember { mutableIntStateOf(0) }
    var assets by remember { mutableStateOf<List<PhotoAssetRef>>(emptyList()) }
    var analyses by remember { mutableStateOf<Map<String, PhotoAnalysis>>(emptyMap()) }
    var clusters by remember { mutableStateOf<List<DuplicateCluster>>(emptyList()) }
    var events by remember { mutableStateOf<List<PhotoEvent>>(emptyList()) }
    var drafts by remember { mutableStateOf<List<CarouselDraft>>(emptyList()) }
    var selectedDraftIndex by remember { mutableIntStateOf(0) }
    var styleConfig by remember { mutableStateOf(PreferenceStore.loadStyleConfig(context)) }
    var prefWeights by remember { mutableStateOf(PreferenceStore.loadWeights(context)) }
    var exportedIds by remember { mutableStateOf(PreferenceStore.loadExportedAssetIds(context)) }
    var modelInstalled by remember { mutableStateOf(ModelManager.isModelInstalled(context)) }
    var statusText by remember { mutableStateOf("Ready. Select photos or scan MediaStore locally.") }
    var isProcessing by remember { mutableStateOf(false) }

    fun analyzeBatch(inputAssets: List<PhotoAssetRef>) {
        scope.launch {
            isProcessing = true
            val usingNeural = styleConfig.neuralVisionEnabled && ModelManager.isModelInstalled(context)
            statusText = if (usingNeural) {
                "Analyzing ${inputAssets.size} photos with MobileNetV3 ONNX..."
            } else {
                "Analyzing ${inputAssets.size} photos locally..."
            }
            val resMap = HashMap<String, PhotoAnalysis>()
            withContext(Dispatchers.Default) {
                if (usingNeural) CurationEngine.ensureOnnxSession(ModelManager.modelFile(context))
                for (a in inputAssets) {
                    val bmp = MediaRepository.decodeSampledBitmap(context, a.contentUri, 256)
                    if (bmp != null) {
                        resMap[a.id] = CurationEngine.analyzeBitmap(a, bmp)
                        bmp.recycle()
                    }
                }
            }
            val dupClusters = CurationEngine.detectDuplicates(inputAssets, resMap)
            val discoveredEvents = CurationEngine.discoverEvents(inputAssets, resMap)
            val generatedDrafts = CurationEngine.generateThreeDrafts(
                inputAssets,
                resMap,
                dupClusters,
                styleConfig,
                excludedExportedIds = exportedIds,
                weights = prefWeights,
            )
            assets = inputAssets
            analyses = resMap
            clusters = dupClusters
            events = discoveredEvents
            drafts = generatedDrafts
            selectedDraftIndex = 0
            isProcessing = false
            statusText = "Done: ${inputAssets.size} photos, ${dupClusters.size} duplicate clusters, ${generatedDrafts.size} drafts."
            if (generatedDrafts.isNotEmpty()) activeTab = 2
        }
    }

    val photoPicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickMultipleVisualMedia(maxItems = 50)
    ) { uris ->
        if (uris.isNotEmpty()) {
            val picked = uris.mapIndexed { idx, u -> MediaRepository.buildAssetFromPickerUri(context, u, idx) }
            analyzeBatch(picked)
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            analyzeBatch(MediaRepository.queryMediaStoreImages(context, 120))
        } else {
            statusText = "Media permission declined. Use Android Photo Picker instead."
        }
    }

    Scaffold(
        topBar = { TopAppBar(title = { Text("InstaCurate AI") }) },
        bottomBar = {
            NavigationBar {
                listOf("Home", "Memories", "Drafts", "Profile").forEachIndexed { idx, label ->
                    NavigationBarItem(
                        selected = activeTab == idx,
                        onClick = { activeTab = idx },
                        icon = { Text(label.take(1)) },
                        label = { Text(label) },
                    )
                }
            }
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .padding(padding)
                .fillMaxSize()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Card(modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(statusText, style = MaterialTheme.typography.bodyMedium)
                    if (isProcessing) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                }
            }

            when (activeTab) {
                0 -> {
                    Text("Take the memories. Let AI curate the story.", style = MaterialTheme.typography.titleLarge)
                    Text(
                        "On-device screening, LSH duplicate clustering, and 3-draft MMR ranking. Originals never leave your device.",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    Button(
                        onClick = {
                            photoPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Open Android Photo Picker")
                    }
                    OutlinedButton(
                        onClick = {
                            val perm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                Manifest.permission.READ_MEDIA_IMAGES
                            } else {
                                Manifest.permission.READ_EXTERNAL_STORAGE
                            }
                            if (ContextCompat.checkSelfPermission(context, perm) == PackageManager.PERMISSION_GRANTED) {
                                analyzeBatch(MediaRepository.queryMediaStoreImages(context, 120))
                            } else {
                                permissionLauncher.launch(perm)
                            }
                        },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Index Library via MediaStore")
                    }
                    Text(
                        "Engine: ${if (modelInstalled && styleConfig.neuralVisionEnabled) "MobileNetV3-Small ONNX" else "Mathematical CV Baseline"} · " +
                            "Analyzed: ${assets.size} · Duplicates: ${clusters.size} · Drafts: ${drafts.size}",
                        style = MaterialTheme.typography.labelMedium,
                    )
                }

                1 -> {
                    Text("Trips & Memories (${events.size})", style = MaterialTheme.typography.titleMedium)
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(events) { ev ->
                            Card(modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(ev.title, style = MaterialTheme.typography.titleSmall)
                                    Text("${ev.assetIds.size} photos", style = MaterialTheme.typography.bodySmall)
                                    Button(onClick = {
                                        val evAssets = assets.filter { it.id in ev.assetIds }
                                        drafts = CurationEngine.generateThreeDrafts(
                                            evAssets,
                                            analyses,
                                            clusters,
                                            styleConfig,
                                            exportedIds,
                                            prefWeights,
                                        )
                                        selectedDraftIndex = 0
                                        activeTab = 2
                                    }) {
                                        Text("Curate This Event")
                                    }
                                }
                            }
                        }
                    }
                }

                2 -> {
                    val activeDraft = drafts.getOrNull(selectedDraftIndex)
                    if (activeDraft == null) {
                        Text("Select photos on Home to generate 3 drafts.")
                    } else {
                        Row(
                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            drafts.forEachIndexed { idx, d ->
                                FilterChip(
                                    selected = idx == selectedDraftIndex,
                                    onClick = { selectedDraftIndex = idx },
                                    label = { Text("Draft ${'A' + idx}: ${d.title}") },
                                )
                            }
                        }

                        // Preset selector
                        Row(
                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            EditingPreset.entries.forEach { preset ->
                                FilterChip(
                                    selected = activeDraft.preset == preset,
                                    onClick = {
                                        drafts = drafts.mapIndexed { i, d ->
                                            if (i == selectedDraftIndex) d.copy(preset = preset) else d
                                        }
                                    },
                                    label = { Text(preset.label) },
                                )
                            }
                        }

                        val activeCaption = activeDraft.customCaption
                            ?: activeDraft.captions.getOrElse(activeDraft.selectedCaptionIndex) { "" }

                        OutlinedTextField(
                            value = activeCaption,
                            onValueChange = { txt ->
                                drafts = drafts.mapIndexed { i, d ->
                                    if (i == selectedDraftIndex) d.copy(customCaption = txt) else d
                                }
                            },
                            label = { Text("Caption (${activeDraft.musicSuggestions.firstOrNull().orEmpty()})") },
                            modifier = Modifier.fillMaxWidth(),
                        )

                        LazyColumn(
                            modifier = Modifier.weight(1f, fill = false),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            items(activeDraft.slides.indices.toList()) { sIdx ->
                                val slide = activeDraft.slides[sIdx]
                                Card(modifier = Modifier.fillMaxWidth()) {
                                    Row(
                                        modifier = Modifier.padding(10.dp).fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("#${sIdx + 1} ${slide.role}", style = MaterialTheme.typography.titleSmall)
                                            Text(slide.reason, style = MaterialTheme.typography.bodySmall)
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                            TextButton(
                                                enabled = sIdx > 0,
                                                onClick = {
                                                    val next = activeDraft.slides.toMutableList()
                                                    val item = next.removeAt(sIdx)
                                                    next.add(sIdx - 1, item)
                                                    drafts = drafts.mapIndexed { i, d ->
                                                        if (i == selectedDraftIndex) d.copy(slides = next) else d
                                                    }
                                                },
                                            ) { Text("↑") }
                                            TextButton(
                                                enabled = activeDraft.slides.size > 1,
                                                onClick = {
                                                    val removedCat = analyses[slide.assetId]?.category
                                                    prefWeights = CurationEngine.applyPreferenceFeedback(
                                                        prefWeights,
                                                        category = removedCat,
                                                        positive = false,
                                                        enabled = styleConfig.personalizationEnabled,
                                                    )
                                                    PreferenceStore.saveWeights(context, prefWeights)
                                                    val next = activeDraft.slides.filterIndexed { idx, _ -> idx != sIdx }
                                                    drafts = drafts.mapIndexed { i, d ->
                                                        if (i == selectedDraftIndex) d.copy(slides = next) else d
                                                    }
                                                },
                                            ) { Text("Drop") }
                                        }
                                    }
                                }
                            }
                        }

                        Button(
                            onClick = {
                                scope.launch {
                                    val uris = withContext(Dispatchers.IO) {
                                        MediaRepository.exportToNextInstaPostCollection(
                                            context,
                                            activeDraft.slides.map { it.contentUri },
                                            activeDraft.preset,
                                        )
                                    }
                                    val ids = activeDraft.slides.map { it.assetId }
                                    PreferenceStore.addExportedAssetIds(context, ids)
                                    exportedIds = PreferenceStore.loadExportedAssetIds(context)
                                    prefWeights = CurationEngine.applyPreferenceFeedback(
                                        prefWeights,
                                        aesthetic = activeDraft.aesthetic,
                                        positive = true,
                                        enabled = styleConfig.personalizationEnabled,
                                    )
                                    PreferenceStore.saveWeights(context, prefWeights)

                                    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                    cm.setPrimaryClip(ClipData.newPlainText("Caption", activeCaption))
                                    statusText = "Saved ${uris.size} slides to Pictures/Next Insta Post & copied caption."
                                    MediaRepository.launchShareSheet(context, uris, activeCaption)
                                }
                            },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text("Approve, Save to Next Insta Post & Share")
                        }
                    }
                }

                3 -> {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        item {
                            Text("Model & Storage", style = MaterialTheme.typography.titleMedium)
                            Text(
                                if (modelInstalled) "MobileNetV3-Small ONNX installed (5.36 MB, SHA-256 verified)."
                                else "Optional MobileNetV3-Small ONNX (5.36 MB) not downloaded — running CV baseline offline.",
                                style = MaterialTheme.typography.bodySmall,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (!modelInstalled) {
                                    Button(onClick = {
                                        scope.launch {
                                            statusText = "Downloading MobileNetV3-Small ONNX (5.36 MB)..."
                                            val res = withContext(Dispatchers.IO) {
                                                ModelManager.downloadAndVerifyModel(
                                                    context,
                                                    "https://instacurate-ai.pages.dev/models/mobilenet_v3_small_int8.onnx",
                                                )
                                            }
                                            modelInstalled = res.isSuccess
                                            if (res.isSuccess) {
                                                styleConfig = styleConfig.copy(neuralVisionEnabled = true)
                                                PreferenceStore.saveStyleConfig(context, styleConfig)
                                                statusText = "MobileNetV3-Small verified & enabled."
                                            } else {
                                                statusText = "Model download unavailable (${res.exceptionOrNull()?.message}). Using CV baseline."
                                            }
                                        }
                                    }) { Text("Download Neural Model") }
                                } else {
                                    OutlinedButton(onClick = {
                                        ModelManager.removeModel(context)
                                        modelInstalled = false
                                        styleConfig = styleConfig.copy(neuralVisionEnabled = false)
                                        PreferenceStore.saveStyleConfig(context, styleConfig)
                                        statusText = "Removed optional ONNX model (freed 5.36 MB)."
                                    }) { Text("Remove Model") }
                                }
                            }
                        }

                        item {
                            Text("Personalization (${prefWeights.totalFeedbackCount} signals)", style = MaterialTheme.typography.titleMedium)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedButton(onClick = {
                                    prefWeights = PreferenceStore.resetWeights(context)
                                    statusText = "Learned aesthetic weights reset."
                                }) { Text("Reset Learned Weights") }
                            }
                        }

                        item {
                            Text("Background Processing (WorkManager)", style = MaterialTheme.typography.titleMedium)
                        }
                        items(ProcessingMode.entries) { mode ->
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(mode.label)
                                RadioButton(
                                    selected = styleConfig.processingMode == mode,
                                    onClick = {
                                        styleConfig = styleConfig.copy(processingMode = mode)
                                        PreferenceStore.saveStyleConfig(context, styleConfig)
                                        CurationWorker.schedule(context, mode)
                                        statusText = "Scheduled WorkManager background curation (${mode.label})."
                                    },
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
