package com.faizanbody.app;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private static final String APK_DIR_NAME = "updates";
    private static final String APK_FILE_NAME = "app-latest.apk";
    private static final int CONNECT_TIMEOUT_MS = 15000;
    private static final int READ_TIMEOUT_MS = 60000;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void getAppVersion(PluginCall call) {
        try {
            PackageManager pm = getContext().getPackageManager();
            String packageName = getContext().getPackageName();
            PackageInfo info = getInstalledPackageInfo(pm, packageName);

            long versionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? info.getLongVersionCode()
                    : info.versionCode;

            JSObject ret = new JSObject();
            ret.put("versionCode", versionCode);
            ret.put("versionName", info.versionName != null ? info.versionName : "1.0");
            ret.put("packageName", packageName);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to read installed app version: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void fetchManifest(PluginCall call) {
        String manifestUrl = call.getString("url");
        if (manifestUrl == null || manifestUrl.trim().isEmpty()) {
            call.reject("Manifest URL is required.");
            return;
        }

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(manifestUrl.trim());
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setUseCaches(false);
                conn.setDefaultUseCaches(false);
                conn.setRequestProperty("Cache-Control", "no-cache, no-store, must-revalidate");
                conn.setRequestProperty("Pragma", "no-cache");
                conn.setRequestProperty("Expires", "0");
                conn.setRequestProperty("Accept", "application/json");
                conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
                conn.setReadTimeout(READ_TIMEOUT_MS);
                conn.connect();

                int statusCode = conn.getResponseCode();
                if (statusCode < 200 || statusCode >= 300) {
                    call.reject("Manifest request failed with HTTP " + statusCode);
                    return;
                }

                StringBuilder sb = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        sb.append(line);
                    }
                }

                JSObject manifest = new JSObject(sb.toString());
                call.resolve(manifest);
            } catch (Exception e) {
                call.reject("Failed to fetch update manifest: " + e.getMessage(), e);
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void canInstallPackages(PluginCall call) {
        boolean canInstall = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            canInstall = getContext().getPackageManager().canRequestPackageInstalls();
        }
        JSObject ret = new JSObject();
        ret.put("canInstall", canInstall);
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent intent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getContext().getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to open install permission settings: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void downloadAndVerifyApk(PluginCall call) {
        String apkUrl = call.getString("apkUrl");
        String expectedSha256 = call.getString("sha256");

        if (apkUrl == null || apkUrl.trim().isEmpty()) {
            call.reject("APK URL is required.");
            return;
        }
        if (expectedSha256 == null || expectedSha256.trim().isEmpty()) {
            call.reject("Expected SHA-256 checksum is required.");
            return;
        }

        final String normalizedExpectedSha = expectedSha256.trim().toLowerCase(Locale.US);

        executor.execute(() -> {
            HttpURLConnection conn = null;
            File updatesDir = new File(getContext().getCacheDir(), APK_DIR_NAME);
            if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                call.reject("Unable to create update cache directory.");
                return;
            }

            File tempFile = new File(updatesDir, APK_FILE_NAME + ".tmp");
            File targetFile = new File(updatesDir, APK_FILE_NAME);
            if (tempFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                tempFile.delete();
            }

            try {
                URL url = new URL(apkUrl.trim());
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setUseCaches(false);
                conn.setDefaultUseCaches(false);
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty("Cache-Control", "no-cache, no-store, must-revalidate");
                conn.setRequestProperty("Pragma", "no-cache");
                conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
                conn.setReadTimeout(READ_TIMEOUT_MS);
                conn.connect();

                int statusCode = conn.getResponseCode();
                if (statusCode < 200 || statusCode >= 300) {
                    call.reject("APK download failed with HTTP " + statusCode);
                    return;
                }

                long totalBytes = conn.getContentLengthLong();
                long downloadedBytes = 0;
                int lastReportedProgress = -1;

                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                byte[] buffer = new byte[16384];

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(tempFile)) {
                    int bytesRead;
                    while ((bytesRead = in.read(buffer)) != -1) {
                        out.write(buffer, 0, bytesRead);
                        digest.update(buffer, 0, bytesRead);
                        downloadedBytes += bytesRead;

                        if (totalBytes > 0) {
                            int progress = (int) Math.min(100, (downloadedBytes * 100L) / totalBytes);
                            if (progress != lastReportedProgress) {
                                lastReportedProgress = progress;
                                emitProgress(progress, downloadedBytes, totalBytes);
                            }
                        }
                    }
                    out.flush();
                }

                if (lastReportedProgress < 100) {
                    emitProgress(100, downloadedBytes, totalBytes > 0 ? totalBytes : downloadedBytes);
                }

                String actualSha256 = bytesToHex(digest.digest());
                if (!actualSha256.equals(normalizedExpectedSha)) {
                    //noinspection ResultOfMethodCallIgnored
                    tempFile.delete();
                    call.reject("APK checksum verification failed. Expected " + normalizedExpectedSha + " but got " + actualSha256);
                    return;
                }

                PackageManager pm = getContext().getPackageManager();
                String expectedPackageName = getContext().getPackageName();
                PackageInfo installedInfo = getInstalledPackageInfo(pm, expectedPackageName);
                long installedVersionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                        ? installedInfo.getLongVersionCode()
                        : installedInfo.versionCode;

                PackageInfo archiveInfo = getArchivePackageInfo(pm, tempFile.getAbsolutePath());
                if (archiveInfo == null) {
                    //noinspection ResultOfMethodCallIgnored
                    tempFile.delete();
                    call.reject("Downloaded file is not a valid Android APK.");
                    return;
                }

                if (!expectedPackageName.equals(archiveInfo.packageName)) {
                    //noinspection ResultOfMethodCallIgnored
                    tempFile.delete();
                    call.reject("APK package mismatch: expected " + expectedPackageName + " but found " + archiveInfo.packageName);
                    return;
                }

                long archiveVersionCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                        ? archiveInfo.getLongVersionCode()
                        : archiveInfo.versionCode;

                if (archiveVersionCode < installedVersionCode) {
                    //noinspection ResultOfMethodCallIgnored
                    tempFile.delete();
                    call.reject("Downloaded APK version (" + archiveVersionCode + ") is older than installed version (" + installedVersionCode + ").");
                    return;
                }

                if (targetFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    targetFile.delete();
                }
                if (!tempFile.renameTo(targetFile)) {
                    call.reject("Failed to finalize downloaded APK file.");
                    return;
                }

                JSObject result = new JSObject();
                result.put("filePath", targetFile.getAbsolutePath());
                result.put("sha256", actualSha256);
                result.put("packageName", archiveInfo.packageName);
                result.put("versionCode", archiveVersionCode);
                result.put("versionName", archiveInfo.versionName != null ? archiveInfo.versionName : "");
                call.resolve(result);
            } catch (Exception e) {
                if (tempFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tempFile.delete();
                }
                call.reject("Failed to download or verify APK: " + e.getMessage(), e);
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        try {
            File apkFile = new File(new File(getContext().getCacheDir(), APK_DIR_NAME), APK_FILE_NAME);
            if (!apkFile.exists()) {
                call.reject("Downloaded APK not found. Please download the update again.");
                return;
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    && !getContext().getPackageManager().canRequestPackageInstalls()) {
                call.reject("Install unknown apps permission is not granted.");
                return;
            }

            String authority = getContext().getPackageName() + ".fileprovider";
            Uri apkUri = FileProvider.getUriForFile(getContext(), authority, apkFile);

            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Failed to launch Android APK installer: " + e.getMessage(), e);
        }
    }

    private void emitProgress(int progress, long downloadedBytes, long totalBytes) {
        JSObject data = new JSObject();
        data.put("progress", progress);
        data.put("downloadedBytes", downloadedBytes);
        data.put("totalBytes", totalBytes);
        notifyListeners("downloadProgress", data);
    }

    @SuppressWarnings("deprecation")
    private PackageInfo getInstalledPackageInfo(PackageManager pm, String packageName)
            throws PackageManager.NameNotFoundException {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0));
        }
        return pm.getPackageInfo(packageName, 0);
    }

    @SuppressWarnings("deprecation")
    private PackageInfo getArchivePackageInfo(PackageManager pm, String archivePath) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return pm.getPackageArchiveInfo(archivePath, PackageManager.PackageInfoFlags.of(0));
        }
        return pm.getPackageArchiveInfo(archivePath, 0);
    }

    private static String bytesToHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format(Locale.US, "%02x", b));
        }
        return sb.toString();
    }
}

