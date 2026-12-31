# Tiltich Smart Farm for Windows · v30

Open **Tiltich-Smart-Farm-v30.exe** on a Windows 10 or 11 x64 PC with .NET Framework 4.8 and the Microsoft Edge WebView2 Runtime. No administrator account is needed. This build is unsigned. Check its SHA-256 against SHA256.txt from a trusted copy of this release. Follow the security policy on your PC.

This app opens [the existing shared farm](https://tiltich-smart-farm.nosh-6705.chatgpt.site/). The Windows shell is version 30. The farm itself receives later web updates from that address. The package contains no farm records, credentials, private photos or database. It does not use the old Windows SQLite archive.

## Upgrade or start

1. Reconnect the old app, let pending uploads finish and review any flagged entries. Close the old window before starting v30. Both versions share one running instance per Windows session.
2. Extract the ZIP to a folder you will keep. Open **Tiltich-Smart-Farm-v30.exe** while connected. The desktop uses the existing Windows profile under `%LOCALAPPDATA%\Tiltich\Desktop`. Keep this folder intact.
3. For worker access choose **Worker PIN** in the app. For owner access click **Google sign-in** in the toolbar, then **Continue with Google** in the browser. Stay in that browser window to use the farm. Approval is required for new accounts. The browser and embedded app maintain separate sign-in and offline data. There is no transfer of cookies, tokens or pending entries between them.
4. Select **Create desktop shortcut** in the menu for the normal app or **Create Google sign-in shortcut** for the browser window. Existing shortcuts are left unchanged. If one points to v18, give that shortcut another name before creating a new one. The Google shortcut uses the `--google` option.
5. Wait for offline readiness in each profile before disconnecting. Reconnect in that same profile to upload pending work. If an entry is flagged, review it in Sync before re-entering it.

**Windows-tests.txt** records automated tests with synthetic data on a local server, including simulated owner access, CSV download and offline reopening. Provider login and real farm updates were excluded. WebView2 components are supplied by Microsoft.

## Rebuilding from the repository

Run `npm run build` from the repository root with the project dependencies present. From `windows` run each command in PowerShell.

```powershell
.\build.ps1 -WithTests
node qa/run.mjs
.\qa\smoke.ps1 -MetadataOnly
.\package.ps1
```

The compiler uses .NET Framework x64 and Microsoft-signed WebView2 SDK files version 1.0.3485.44. Set `WV2_SDK` to the folder containing the Core, Wpf and x64 loader DLLs if it differs from the default Visual Studio path in build.ps1. The full smoke check without `-MetadataOnly` requires the desktop app to be closed. The package is written under `out` and can be rebuilt separately from the web UI.
