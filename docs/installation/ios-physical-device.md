# Native iPhone Installation & Physical-Device Testing Guide (Xcode + Personal Team)

This guide covers installing and testing `apps/ios/InstaCurateAI.xcodeproj` on a physical iPhone from your **MacBook Pro (M1 Pro)** using a **free Apple Personal Team** (no \$99/year Apple Developer Program membership required).

## 1. Open and Configure Signing in Xcode
1. Open `InstaCurate-AI/apps/ios/InstaCurateAI.xcodeproj` in **Xcode 27.2**.
2. In the left Project Navigator, select the top-level **InstaCurateAI** project, then select the **InstaCurateAI** target under **TARGETS**.
3. Open the **Signing & Capabilities** tab.
4. Ensure **Automatically manage signing** is checked.
5. Under **Team**, select your personal Apple ID (**Personal Team**).
6. Change **Bundle Identifier** from `com.instacurate.app` to a globally unique reverse-DNS identifier for your personal build (for example, `com.vinaykumar.instacurate-personal`).

## 2. Prepare Your Physical iPhone
1. Connect your iPhone to your MacBook Pro via USB-C / Lightning and tap **Trust This Computer** on the iPhone.
2. On iPhone, enable **Developer Mode**: **Settings → Privacy & Security → Developer Mode → On** (requires device restart).
3. In Xcode's top destination bar, select your physical iPhone.
4. Click **Run** (`⌘R`).
5. On first launch, iOS will prompt **Untrusted Developer**. On iPhone go to **Settings → General → VPN & Device Management**, select your Apple ID under *Developer App*, and tap **Trust**.

## 3. Physical-Device Verification Checklist
Run each check manually on your connected iPhone (simulator compilation alone does not verify physical PhotoKit/BGTask behavior):
- [ ] **Full vs. Limited Photo Access:** Grant *Limited Access* first, select 10–20 photos, verify only selected photos appear; then grant *Full Access* and verify incremental indexing.
- [ ] **Real Photo Analysis & Vision:** Tap *Grant Photo Access & Curate Recent Photos* and verify Apple Vision classification (`soloPortrait`, `groupPhoto`, `landscape`, `food`, etc.) completes without downloading your entire iCloud library.
- [ ] **Trip Discovery & Three Drafts:** Verify Memories shows clustered events and Drafts shows 3 distinct carousels (`Draft A`, `Draft B`, `Draft C`).
- [ ] **Carousel Editing & Core Image Preview:** Reorder a slide (`↑`), drop a slide, edit/copy caption, and trigger *Prepare Share Sheet Handoff* to verify Core Image filter rendering + `UIActivityViewController`.
- [ ] **Apple Photos Album Creation:** Tap *Approve & Save to Next Insta Post* and confirm an album named **Next Insta Post** appears in the Apple Photos app without duplicating original files.
- [ ] **Background Task Registration (`BGTaskScheduler`):** Tap *Schedule Background Indexing* in Profile → open Xcode debugger console or `e -l objc -- (void)[[BGTaskScheduler sharedScheduler] _simulateLaunchForTaskWithIdentifier:@"com.instacurate.app.curation"]` to test task execution and expiration handling.
- [ ] **Notifications & Instagram Handoff:** Verify local notification permission prompt and manual Share Sheet handoff into Instagram.

## 4. Free Personal-Team Provisioning Limitations
- **7-Day Certificate Expiry:** Apps signed with a free Personal Team expire after **7 days** and must be re-run from Xcode (up to 3 active sideloaded apps per Apple ID).
- **Unavailable Paid Entitlements:** Push notifications (APNs), iCloud CloudKit containers, Associated Domains, and public TestFlight/App Store distribution require a paid Apple Developer Program membership. InstaCurate AI requires **none** of those for local operation.
- **Public Distribution:** Public iPhone users should install the **Cloudflare Pages PWA** via Safari (**Share → Add to Home Screen**).
