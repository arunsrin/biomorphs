# Android Development Environment Setup (Windows 11 ARM64)

This guide documents the local Android toolchain on this **Windows 11 ARM64** workstation.

---

## Verified Installed Components

- **Android CLI (`android`):** `1.1.17205650` (installed via WinGet `Google.AndroidCLI`)
- **JDK:** Microsoft Build of OpenJDK 21 (`21.0.13.1`, native ARM64) at `C:\Program Files\Microsoft\jdk-21.0.13.103-hotspot`
- **Android SDK Location:** `C:\Users\gnuar\AppData\Local\Android\Sdk`
- **Installed SDK Packages:**
  - `platform-tools` (`37.0.3`, `adb` verified running)
  - `cmdline-tools/latest` (`24.0.0`)
  - `platforms/android-35` (`2.0.0`, Android 15)
  - `build-tools/35.0.1` (`35.0.1`)
  - `build/templates` (`0.1.3`)
  - `system-images/android-35/google_apis_playstore/arm64-v8a` (`9.0.0`)

---

## Important Note on Windows ARM64 Emulator Support

Google's official Android SDK repository currently does not ship an `emulator` binary for `windows_arm64` (`android sdk install emulator` logs `No url for emulator. Ignoring.`).

**What works natively right now:**
- Full Gradle builds, Kotlin compilation, Android Lint, and JVM unit tests (`./gradlew testDebugUnitTest lintDebug assembleDebug`).
- Deploying & inspecting via `adb` and `android run` / `android layout` / `android screen` on:
  1. **Physical Android device** (USB debugging or Wireless Debugging via `adb pair` / `adb connect`) — recommended for 60fps Canvas & touch testing.
  2. **Remote physical device streaming** via `android device remote` (requires `android auth login` and a Google Cloud project).
  3. **Optional community Windows ARM64 emulator / WHPX build** (if local virtual device testing without a physical phone is needed later).

---

## Verification Commands

```powershell
java -version
android info
android sdk list
C:\Users\gnuar\AppData\Local\Android\Sdk\platform-tools\adb.exe devices
```
