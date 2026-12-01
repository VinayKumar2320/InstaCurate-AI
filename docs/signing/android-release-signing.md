# Permanent Android Release Signing & Key Backup

## 1. Keystore Location & Security
- **Keystore Path (outside Git repository):** `~/.instacurate-signing/instacurate-release.jks` (`chmod 600`)
- **Signing Properties (outside Git repository):** `~/.instacurate-signing/key.properties` (`chmod 600`)
- **Key Algorithm:** `RSA 2048-bit` (`SHA256withRSA`), validity `9,125 days` (~25 years)
- **Key Alias:** `instacurate-release`
- **Gradle Integration:** [app/build.gradle.kts](file:///Users/vinaykumar/Documents/Documents/Vinay%20Data/NYU%20Masters/Personal%20project%20resume/Instapost%20auto/InstaCurate-AI/apps/android/app/build.gradle.kts) reads credentials exclusively from environment variables (`ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) or `~/.instacurate-signing/key.properties`. Neither `.jks` nor `key.properties` is tracked by Git.

## 2. Verified Signing Certificate Fingerprints
Verified via `apksigner verify --print-certs`:
- **Owner DN:** `CN=InstaCurate AI, O=InstaCurate Open Source, C=US`
- **SHA-256:** `96fd3ea4122a5747f173f11609050932b2f3e8475878ae024ef25d76ee9d1b33`
- **SHA-1:** `1e2652fe9c5f2b07ef14c7623df5f4af0e09efc5`
- **MD5:** `eda2e831643417ca8d30dfb8d96466d6`

> **Important:** Future Android updates (`versionCode` 2, 3, ...) MUST be signed with this exact same keystore so existing users can upgrade smoothly without uninstalling InstaCurate AI.

## 3. Secure Backup Instructions
1. Store an encrypted copy of `~/.instacurate-signing/instacurate-release.jks` and `~/.instacurate-signing/key.properties` in an offline encrypted volume (e.g., encrypted USB drive or macOS encrypted sparseimage / 1Password secure document).
2. Example encrypted archive backup command:
   ```bash
   tar -czf - -C ~ .instacurate-signing | openssl enc -aes-256-cbc -pbkdf2 -out ~/Desktop/instacurate-signing-backup.tar.gz.enc
   ```
3. Store the encryption passphrase separately from the backup file and **never** commit the keystore or backup archive to GitHub.
4. For CI/CD release signing in GitHub Actions, encode the keystore as base64 (`base64 -i ~/.instacurate-signing/instacurate-release.jks`) into GitHub Repository Secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`).
