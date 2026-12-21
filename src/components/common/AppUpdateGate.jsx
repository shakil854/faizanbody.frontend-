import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertTriangle,
  Download,
  RefreshCw,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import { AppUpdate } from '../../plugins/appUpdate';
import './AppUpdateGate.css';

const DEFAULT_RENDER_URL = 'https://syncrobytetech-faizan.onrender.com';

function resolveManifestUrl() {
  const baseUrl = (
    import.meta.env.VITE_RENDER_FRONTEND_URL ||
    import.meta.env.VITE_APP_UPDATE_URL ||
    DEFAULT_RENDER_URL
  )
    .trim()
    .replace(/\/+$/, '');

  return `${baseUrl}/version.json?t=${Date.now()}`;
}

export function AppUpdateGate({ children }) {
  const isNativeAndroid = useMemo(
    () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android',
    []
  );

  // Skip update gate completely in standard web browsers
  const [status, setStatus] = useState(isNativeAndroid ? 'checking' : 'ready');
  // status: 'checking' | 'ready' | 'check_failed' | 'update_required' | 'permission_required' | 'downloading' | 'installing' | 'update_failed'
  const [installedInfo, setInstalledInfo] = useState(null);
  const [manifest, setManifest] = useState(null);
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');
  const pendingInstallAfterPermissionRef = useRef(false);

  const runVersionCheck = useCallback(async () => {
    const installed = await AppUpdate.getAppVersion();
    setInstalledInfo(installed);

    const latest = await AppUpdate.fetchManifest({
      url: resolveManifestUrl(),
    });
    setManifest(latest);

    const installedCode = Number(installed?.versionCode || 0);
    const latestCode = Number(latest?.versionCode || 0);

    if (!latestCode || Number.isNaN(latestCode)) {
      throw new Error('Invalid version manifest received from server.');
    }

    if (latestCode > installedCode) {
      const perm = await AppUpdate.canInstallPackages();
      if (!perm?.canInstall) {
        setStatus('permission_required');
      } else {
        setStatus('update_required');
      }
    } else {
      setStatus('ready');
    }
  }, []);

  const checkForUpdate = useCallback(async () => {
    if (!isNativeAndroid) {
      setStatus('ready');
      return;
    }

    setStatus('checking');
    setErrorMessage('');

    try {
      await runVersionCheck();
    } catch (err) {
      setErrorMessage(
        err?.message || 'Unable to verify app version. Please check your internet connection.'
      );
      setStatus('check_failed');
    }
  }, [isNativeAndroid, runVersionCheck]);

  useEffect(() => {
    if (!isNativeAndroid) return undefined;
    let active = true;

    runVersionCheck().catch((err) => {
      if (!active) return;
      setErrorMessage(
        err?.message || 'Unable to verify app version. Please check your internet connection.'
      );
      setStatus('check_failed');
    });

    return () => {
      active = false;
    };
  }, [isNativeAndroid, runVersionCheck]);

  // Listen to native download progress events (0..100%)
  useEffect(() => {
    if (!isNativeAndroid) return undefined;

    let listenerHandle = null;
    let active = true;

    AppUpdate.addListener('downloadProgress', (event) => {
      if (!active) return;
      const pct = Math.max(0, Math.min(100, Number(event?.progress || 0)));
      setProgress(pct);
    }).then((handle) => {
      if (active) {
        listenerHandle = handle;
      } else {
        handle.remove();
      }
    });

    return () => {
      active = false;
      if (listenerHandle) {
        listenerHandle.remove();
      }
    };
  }, [isNativeAndroid]);

  const startUpdateFlow = useCallback(async () => {
    if (!manifest) return;
    setErrorMessage('');

    try {
      const perm = await AppUpdate.canInstallPackages();
      if (!perm?.canInstall) {
        pendingInstallAfterPermissionRef.current = true;
        setStatus('permission_required');
        return;
      }

      setProgress(0);
      setStatus('downloading');

      await AppUpdate.downloadAndVerifyApk({
        apkUrl: manifest.apkUrl,
        sha256: manifest.sha256,
      });

      setStatus('installing');
      await AppUpdate.installApk();
      // Keep blocking gate open until the user finishes installing the new APK
      setStatus('update_required');
    } catch (err) {
      setErrorMessage(
        err?.message || 'Update download or verification failed. Please retry.'
      );
      setStatus('update_failed');
    }
  }, [manifest]);

  // Re-check unknown-app install permission automatically when returning from Android Settings
  useEffect(() => {
    if (!isNativeAndroid) return undefined;

    const handleVisibilityOrFocus = async () => {
      if (document.visibilityState === 'hidden') return;
      if (status !== 'permission_required') return;

      try {
        const perm = await AppUpdate.canInstallPackages();
        if (perm?.canInstall) {
          if (pendingInstallAfterPermissionRef.current) {
            pendingInstallAfterPermissionRef.current = false;
            startUpdateFlow();
          } else {
            setStatus('update_required');
          }
        }
      } catch {
        // Ignore transient resume errors
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [isNativeAndroid, status, startUpdateFlow]);

  const handleOpenPermissionSettings = async () => {
    try {
      pendingInstallAfterPermissionRef.current = true;
      await AppUpdate.openInstallPermissionSettings();
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to open Android install permission settings.');
    }
  };

  if (!isNativeAndroid || status === 'ready') {
    return children;
  }

  return (
    <div className="update-gate-backdrop" role="dialog" aria-modal="true">
      <div className="update-gate-card">
        {status === 'checking' && (
          <>
            <div className="update-gate-header">
              <div className="update-gate-icon">
                <RefreshCw size={22} className="update-gate-spinner" />
              </div>
              <div>
                <h2 className="update-gate-title">Checking for Updates</h2>
                <p className="update-gate-subtitle">
                  Verifying latest release version...
                </p>
              </div>
            </div>
          </>
        )}

        {status === 'check_failed' && (
          <>
            <div className="update-gate-header">
              <div className="update-gate-icon is-warning">
                <WifiOff size={22} />
              </div>
              <div>
                <h2 className="update-gate-title">Update Check Required</h2>
                <p className="update-gate-subtitle">
                  Internet connection is required to verify the latest app version.
                </p>
              </div>
            </div>

            {errorMessage && (
              <div className="update-gate-alert is-warning">{errorMessage}</div>
            )}

            <button
              type="button"
              className="update-gate-btn"
              onClick={checkForUpdate}
            >
              <RefreshCw size={18} />
              Retry Check
            </button>
          </>
        )}

        {(status === 'update_required' ||
          status === 'permission_required' ||
          status === 'downloading' ||
          status === 'installing' ||
          status === 'update_failed') && (
          <>
            <div className="update-gate-header">
              <div
                className={`update-gate-icon ${
                  status === 'update_failed'
                    ? 'is-error'
                    : status === 'permission_required'
                    ? 'is-warning'
                    : ''
                }`}
              >
                {status === 'update_failed' ? (
                  <AlertTriangle size={22} />
                ) : status === 'permission_required' ? (
                  <ShieldAlert size={22} />
                ) : (
                  <Download size={22} />
                )}
              </div>
              <div>
                <h2 className="update-gate-title">Mandatory Update Available</h2>
                <p className="update-gate-subtitle">
                  Please update to the latest version to continue using the app.
                </p>
              </div>
            </div>

            <div className="update-gate-versions">
              <div className="update-gate-ver-box">
                <span className="update-gate-ver-label">Installed</span>
                <span className="update-gate-ver-value">
                  v{installedInfo?.versionName || '1.0'} ({installedInfo?.versionCode ?? '-'})
                </span>
              </div>
              <div className="update-gate-ver-box">
                <span className="update-gate-ver-label">Latest</span>
                <span className="update-gate-ver-value is-latest">
                  v{manifest?.versionName || '-'} ({manifest?.versionCode ?? '-'})
                </span>
              </div>
            </div>

            {manifest?.releaseNotes && (
              <div className="update-gate-notes">
                <div className="update-gate-notes-heading">Release Notes</div>
                <div>{manifest.releaseNotes}</div>
              </div>
            )}

            {status === 'permission_required' && (
              <div className="update-gate-alert is-warning">
                <strong>Permission Required:</strong> Android requires &ldquo;Allow from this
                source&rdquo; permission to install app updates. Tap the button below, enable the
                toggle in Settings, and return to this app.
              </div>
            )}

            {status === 'update_failed' && errorMessage && (
              <div className="update-gate-alert is-error">{errorMessage}</div>
            )}

            {(status === 'downloading' || status === 'installing') && (
              <div className="update-gate-progress-wrap">
                <div className="update-gate-progress-top">
                  <span>
                    {status === 'installing'
                      ? 'Verifying & Opening Installer...'
                      : 'Downloading Update APK...'}
                  </span>
                  <span>{progress}%</span>
                </div>
                <div className="update-gate-progress-track">
                  <div
                    className="update-gate-progress-fill"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            {status === 'permission_required' ? (
              <button
                type="button"
                className="update-gate-btn is-warning"
                onClick={handleOpenPermissionSettings}
              >
                <ShieldAlert size={18} />
                Allow Install Permission
              </button>
            ) : status === 'update_failed' ? (
              <button
                type="button"
                className="update-gate-btn"
                onClick={startUpdateFlow}
              >
                <RefreshCw size={18} />
                Retry Update
              </button>
            ) : (
              <button
                type="button"
                className="update-gate-btn"
                onClick={startUpdateFlow}
                disabled={status === 'downloading' || status === 'installing'}
              >
                {status === 'downloading' || status === 'installing' ? (
                  <>
                    <RefreshCw size={18} className="update-gate-spinner" />
                    {status === 'installing' ? 'Launching Installer...' : `Downloading ${progress}%`}
                  </>
                ) : (
                  <>
                    <Download size={18} />
                    Update Now
                  </>
                )}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default AppUpdateGate;
