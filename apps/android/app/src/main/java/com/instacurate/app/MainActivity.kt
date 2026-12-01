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
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.instacurate.app.data.MediaRepository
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
    var styleConfig by remember { mutableStateOf(UserStyleConfig()) }
    var statusText by remember { mutableStateOf("Ready. Select photos or scan MediaStore locally.") }
    var isProcessing by remember { mutableStateOf(false) }

    fun analyzeBatch(inputAssets: List<PhotoAssetRef>) {
        scope.launch {
            isProcessing = true
            statusText = "Analyzing ${inputAssets.size} photos on-device..."
            val resMap = HashMap<String, PhotoAnalysis>()
            withContext(Dispatchers.Default) {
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
            val generatedDrafts = CurationEngine.generateThreeDrafts(inputAssets, resMap, dupClusters, styleConfig)
            assets = inputAssets
            analyses = resMap
            clusters = dupClusters
            events = discoveredEvents
            drafts = generatedDrafts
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
            val msImages = MediaRepository.queryMediaStoreImages(context, 120)
            analyzeBatch(msImages)
        } else {
            statusText = "Media permission declined. Use Android Photo Picker instead."
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(title = { Text("InstaCurate AI") })
        },
        bottomBar = {
            NavigationBar {
                listOf("Home", "Memories", "Drafts", "Settings").forEachIndexed { idx, label ->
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
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(statusText, style = MaterialTheme.typography.bodyMedium)
                    if (isProcessing) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                }
            }

            when (activeTab) {
                0 -> {
                    Text("Take the memories. Let AI curate the story.", style = MaterialTheme.typography.titleLarge)
                    Text(
                        "All screening, perceptual hashing, duplicate clustering, and draft selection run locally on your Android device.",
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
                        "Analyzed: ${assets.size} · Duplicate Clusters: ${clusters.size} · Drafts: ${drafts.size}",
                        style = MaterialTheme.typography.labelMedium,
                    )
                }

                1 -> {
                    Text("Discovered Trips & Memories (${events.size})", style = MaterialTheme.typography.titleMedium)
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(events) { ev ->
                            Card(modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(12.dp)) {
                                    Text(ev.title, style = MaterialTheme.typography.titleSmall)
                                    Text("${ev.assetIds.size} photos", style = MaterialTheme.typography.bodySmall)
                                }
                            }
                        }
                    }
                }

                2 -> {
                    Text("Curated Drafts (${drafts.size})", style = MaterialTheme.typography.titleMedium)
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(drafts) { draft ->
                            Card(modifier = Modifier.fillMaxWidth()) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(draft.title, style = MaterialTheme.typography.titleMedium)
                                    Text("${draft.slides.size} slides · ${draft.captions.firstOrNull().orEmpty()}")
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Button(onClick = {
                                            scope.launch {
                                                val uris = withContext(Dispatchers.IO) {
                                                    MediaRepository.exportToNextInstaPostCollection(
                                                        context,
                                                        draft.slides.map { it.contentUri },
                                                    )
                                                }
                                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                                cm.setPrimaryClip(ClipData.newPlainText("Caption", draft.captions.firstOrNull().orEmpty()))
                                                statusText = "Exported ${uris.size} ordered slides to Pictures/Next Insta Post & copied caption."
                                                MediaRepository.launchShareSheet(context, uris, draft.captions.firstOrNull().orEmpty())
                                            }
                                        }) {
                                            Text("Approve & Next Insta Post")
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                3 -> {
                    Text("Background Processing & Privacy", style = MaterialTheme.typography.titleMedium)
                    ProcessingMode.entries.forEach { mode ->
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(mode.label)
                            RadioButton(
                                selected = styleConfig.processingMode == mode,
                                onClick = {
                                    styleConfig = styleConfig.copy(processingMode = mode)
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
