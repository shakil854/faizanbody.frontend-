import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from './context/AuthContext';
import { LoginPage } from './components/auth/LoginPage';
import { ChangePasswordModal } from './components/auth/ChangePasswordModal';
import { AppHeader } from './components/common/AppHeader';
import { HomePage } from './components/home/HomePage';
import { WorkersPage } from './components/workers/WorkersPage';
import { OrdersPage } from './components/orders/OrdersPage';
import { QuotationsPage } from './components/quotations/QuotationsPage';
import { StockPage } from './components/stock/StockPage';
import { UsersPage } from './components/users/UsersPage';
import { TruckAccountPage } from './components/truckAccount/TruckAccountPage';
import { VyapariPage } from './components/vyapari/VyapariPage';
import { RojmedPage } from './components/rojmed/RojmedPage';
import { NotesPage } from './components/notes/NotesPage';
import { WorkerFormModal } from './components/workers/WorkerFormModal';
import { BackupPage } from './components/backup/BackupPage';
import { DeleteRequestsPage } from './components/deleteRequests/DeleteRequestsPage';
import { DeleteRequestProvider } from './context/DeleteRequestContext';
import { GstCalculatorLock } from './components/calculator/GstCalculatorLock';
import { CalculatorLockModal } from './components/calculator/CalculatorLockModal';
import { authService } from './services/authService';
import { Snackbar } from './components/workers/Snackbar';
import { BottomNav } from './components/common/BottomNav';
import { workerService } from './services/workerService';
import { stockService } from './services/stockService';
import { orderService } from './services/orderService';
import { quotationService } from './services/quotationService';
import { userService } from './services/userService';
import { calculateOrderProgress } from './components/orders/orderConstants';
import { isLeavingSoon } from './utils/dateAlerts';
import { beginCalcLockSuspend, endCalcLockSuspend, isCalcLockSuspended } from './utils/calcLockGuard';
import './App.css';

export function App() {
  const { isAuthenticated, loading: authLoading, isAdmin, canAccessModule, user } = useAuth();

  const [currentPage, setCurrentPage] = useState(() => {
    const hash = window.location.hash;
    if (hash === '#workers') return 'workers';
    if (hash === '#orders') return 'orders';
    if (hash === '#quotations') return 'quotations';
    if (hash === '#stock') return 'stock';
    if (hash === '#truck_accounts' || hash === '#truck-accounts') return 'truck_accounts';
    if (hash === '#vyapari' || hash === '#vyapari_accounts' || hash === '#vyapari-accounts') return 'vyapari';
    if (hash === '#rojmed') return 'rojmed';
    if (hash === '#notes') return 'notes';
    if (hash === '#users') return 'users';
    if (hash === '#backup') return 'backup';
    if (hash === '#delete_requests' || hash === '#delete-requests') return 'delete_requests';
    return 'home';
  });

  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [isCalcLockModalOpen, setIsCalcLockModalOpen] = useState(false);
  const [calcLockChecking, setCalcLockChecking] = useState(true);
  const [calcLockEnabled, setCalcLockEnabled] = useState(
    () => localStorage.getItem('faizanbody_calc_lock_enabled') === '1'
  );
  const [isCalcUnlocked, setIsCalcUnlocked] = useState(
    () => sessionStorage.getItem('faizanbody_calc_unlocked') === '1'
  );
  const [snackbar, setSnackbar] = useState({ message: '', type: 'info' });

  // Navigation history stack for Android hardware back button
  const navStackRef = useRef([currentPage || 'home']);
  const lastBackPressTimeRef = useRef(0);
  const isProgrammaticHashRef = useRef(false);
  const [workerCount, setWorkerCount] = useState(0);
  const [alertCount, setAlertCount] = useState(0);
  const [stockCount, setStockCount] = useState(0);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [orderCount, setOrderCount] = useState(0);
  const [inProgressOrderCount, setInProgressOrderCount] = useState(0);
  const [incomingOrderCount, setIncomingOrderCount] = useState(0);
  const [userCount, setUserCount] = useState(0);

  const handleAlertCountChange = useCallback((cnt) => {
    setAlertCount((prev) => (prev !== cnt ? cnt : prev));
  }, []);

  // Check GST Calculator Lock status on mount and whenever logged-in user changes
  useEffect(() => {
    let active = true;
    authService
      .getCalculatorLockStatus()
      .then((res) => {
        if (!active) return;
        const enabled = Boolean(res?.enabled);
        setCalcLockEnabled(enabled);
        localStorage.setItem('faizanbody_calc_lock_enabled', enabled ? '1' : '0');
      })
      .catch(() => {
        // Keep cached localStorage fallback if offline
      })
      .finally(() => {
        if (active) setCalcLockChecking(false);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, user?.id]);

  const handleUnlockCalculator = useCallback(() => {
    sessionStorage.setItem('faizanbody_calc_unlocked', '1');
    setIsCalcUnlocked(true);
  }, []);

  const handleLockCalculator = useCallback(() => {
    sessionStorage.removeItem('faizanbody_calc_unlocked');
    setIsCalcUnlocked(false);
  }, []);

  const handleVerifyCalculatorPin = useCallback(async (pin) => {
    const res = await authService.verifyCalculatorPin(pin);
    return Boolean(res?.valid);
  }, []);

  // Auto-lock ONLY on actual window/tab/app switch (never on in-app actions or file/camera pickers)
  useEffect(() => {
    if (!calcLockEnabled) return;
    let stateListener = null;

    const lockNow = () => {
      if (isCalcLockSuspended()) return;
      sessionStorage.removeItem('faizanbody_calc_unlocked');
      setIsCalcUnlocked(false);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        lockNow();
      }
    };

    // Guard OS file picker (<input type="file">), both direct clicks and programmatic .click()
    let filePickerSuspended = false;
    let filePickerTimeout = null;
    const startFilePickerGuard = () => {
      if (filePickerSuspended) return;
      filePickerSuspended = true;
      beginCalcLockSuspend();
      clearTimeout(filePickerTimeout);
      filePickerTimeout = setTimeout(stopFilePickerGuard, 60000);
    };
    const stopFilePickerGuard = () => {
      if (!filePickerSuspended) return;
      filePickerSuspended = false;
      clearTimeout(filePickerTimeout);
      endCalcLockSuspend(1200);
    };

    const handleFileClick = (e) => {
      const input = e.target?.closest?.('input[type="file"]');
      if (input || (e.target?.tagName === 'INPUT' && e.target.type === 'file')) {
        startFilePickerGuard();
      }
    };

    const originalInputClick = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function patchedInputClick(...args) {
      if (this.type === 'file') {
        startFilePickerGuard();
      }
      return originalInputClick.apply(this, args);
    };

    const handleFileDone = (e) => {
      if (e.target?.tagName === 'INPUT' && e.target.type === 'file') {
        stopFilePickerGuard();
      }
    };

    const handleWindowFocusReturn = () => {
      if (filePickerSuspended) {
        stopFilePickerGuard();
      }
    };

    document.addEventListener('click', handleFileClick, true);
    document.addEventListener('change', handleFileDone, true);
    document.addEventListener('cancel', handleFileDone, true);
    window.addEventListener('focus', handleWindowFocusReturn);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', lockNow);

    Promise.all([import('@capacitor/core'), import('@capacitor/app')])
      .then(([{ Capacitor }, { App: CapApp }]) => {
        if (!Capacitor.isNativePlatform()) return null;
        return CapApp.addListener('appStateChange', ({ isActive }) => {
          if (!isActive) {
            lockNow();
          }
        });
      })
      .then((listener) => {
        stateListener = listener;
      })
      .catch(() => {});

    return () => {
      HTMLInputElement.prototype.click = originalInputClick;
      stopFilePickerGuard();
      document.removeEventListener('click', handleFileClick, true);
      document.removeEventListener('change', handleFileDone, true);
      document.removeEventListener('cancel', handleFileDone, true);
      window.removeEventListener('focus', handleWindowFocusReturn);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', lockNow);
      if (stateListener && typeof stateListener.remove === 'function') {
        stateListener.remove();
      }
    };
  }, [calcLockEnabled]);

  // Keep track of worker count & 5-day leaving alerts & stock counts & orders & users for nav badges
  useEffect(() => {
    if (!isAuthenticated) return;

    workerService
      .getWorkers()
      .then((res) => {
        if (res && res.data) {
          setWorkerCount(res.data.length);
          const alerts = res.data.filter((w) => isLeavingSoon(w.going_date)).length;
          setAlertCount(alerts);
        }
      })
      .catch(() => { });

    stockService
      .getItems()
      .then((res) => {
        if (res && res.data) {
          setStockCount(res.data.length);
          const low = res.data.filter((i) => Number(i.quantity) <= Number(i.min_alert_quantity)).length;
          setLowStockCount(low);
        }
      })
      .catch(() => { });

    const unsubStock = stockService.subscribeItems((items) => {
      setStockCount(items.length);
      const low = items.filter((i) => Number(i.quantity) <= Number(i.min_alert_quantity)).length;
      setLowStockCount(low);
    });

    const checkOrderCompleted = (order) => {
      const { total, done } = calculateOrderProgress(order);
      return order.status === 'Completed' || (total > 0 && done === total);
    };

    orderService
      .getOrders()
      .then((res) => {
        if (res && res.data) {
          setOrderCount(res.data.length);
          const incoming = res.data.filter((o) => o.status === 'Incoming').length;
          setIncomingOrderCount(incoming);
          const inProg = res.data.filter((o) => !checkOrderCompleted(o) && o.status !== 'Incoming' && o.status !== 'Cancelled').length;
          setInProgressOrderCount(inProg);
        }
      })
      .catch(() => { });

    const unsubOrders = orderService.subscribe((orders) => {
      setOrderCount(orders.length);
      const incoming = orders.filter((o) => o.status === 'Incoming').length;
      setIncomingOrderCount(incoming);
      const inProg = orders.filter((o) => !checkOrderCompleted(o) && o.status !== 'Incoming' && o.status !== 'Cancelled').length;
      setInProgressOrderCount(inProg);
    });

    let unsubUsers = () => { };
    if (isAdmin) {
      userService
        .getUsers()
        .then((res) => {
          if (res && res.data) {
            setUserCount(res.data.length);
          }
        })
        .catch(() => { });

      unsubUsers = userService.subscribeUsers((usersList) => {
        setUserCount(usersList.length);
      });
    }

    return () => {
      unsubStock();
      unsubOrders();
      unsubUsers();
    };
  }, [currentPage, isAuthenticated, isAdmin]);

  // Redirect away if current page is unauthorized
  useEffect(() => {
    if (!authLoading && isAuthenticated) {
      if (currentPage === 'truck_accounts' && !isAdmin && !canAccessModule('truck_accounts')) {
        setCurrentPage('home');
        window.location.hash = '#home';
      }
      if (currentPage === 'rojmed' && !isAdmin && !canAccessModule('rojmed')) {
        setCurrentPage('home');
        window.location.hash = '#home';
      }
      if (currentPage === 'quotations' && !isAdmin && !canAccessModule('quotations')) {
        setCurrentPage('home');
        window.location.hash = '#home';
      }
      if ((currentPage === 'users' || currentPage === 'backup') && !isAdmin) {
        setCurrentPage('home');
        window.location.hash = '#home';
      }
    }
  }, [authLoading, isAuthenticated, currentPage, isAdmin, canAccessModule]);

  // Sync hash with browser history for Android back gesture / back button
  useEffect(() => {
    const handleHashChange = () => {
      if (isProgrammaticHashRef.current) return;
      const hash = window.location.hash;
      const targetPage = hash === '#workers' ? 'workers'
        : hash === '#orders' ? 'orders'
          : hash === '#quotations' ? ((isAdmin || canAccessModule('quotations')) ? 'quotations' : 'home')
            : hash === '#stock' ? 'stock'
              : (hash === '#truck_accounts' || hash === '#truck-accounts') ? ((isAdmin || canAccessModule('truck_accounts')) ? 'truck_accounts' : 'home')
                : (hash === '#vyapari' || hash === '#vyapari_accounts' || hash === '#vyapari-accounts') ? ((isAdmin || canAccessModule('vyapari')) ? 'vyapari' : 'home')
                  : hash === '#rojmed' ? ((isAdmin || canAccessModule('rojmed')) ? 'rojmed' : 'home')
                  : hash === '#users' ? (isAdmin ? 'users' : 'home')
                    : hash === '#backup' ? (isAdmin ? 'backup' : 'home')
                      : (hash === '#delete_requests' || hash === '#delete-requests') ? 'delete_requests'
                        : 'home';

      setCurrentPage((prev) => {
        if (prev !== targetPage) {
          // Keep navigation stack in sync
          const stack = navStackRef.current;
          if (stack.length >= 2 && stack[stack.length - 2] === targetPage) {
            stack.pop();
          } else if (stack[stack.length - 1] !== targetPage) {
            stack.push(targetPage);
          }
          return targetPage;
        }
        return prev;
      });
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [isAdmin, canAccessModule]);

  // Native Android Capacitor hardware back button & status bar integration
  useEffect(() => {
    let backListener = null;

    import('@capacitor/app')
      .then(({ App: CapApp }) => {
        return CapApp.addListener('backButton', () => {
          // 0. If Calculator Lock is active, do not interact with hidden app/modals behind it
          if (calcLockEnabled && !isCalcUnlocked) {
            return;
          }

          // 1. Check if quick add modal is open
          if (isQuickAddOpen) {
            setIsQuickAddOpen(false);
            return;
          }

          // 2. Check if change password modal is open
          if (isChangePasswordOpen) {
            setIsChangePasswordOpen(false);
            return;
          }

          // 2b. Check if calculator lock settings modal is open
          if (isCalcLockModalOpen) {
            setIsCalcLockModalOpen(false);
            return;
          }

          // 3. Priority 1: If any photo lightbox is open, close ONLY the lightbox first
          const openLightboxCloseBtn = document.querySelector(
            '.order-photo-lightbox .lightbox-close, .order-photos-overlay .photos-close-btn'
          );
          if (openLightboxCloseBtn) {
            openLightboxCloseBtn.click();
            return;
          }

          // 3b. If any in-page modal / popup / dialog is open, close it next
          const openModalCloseBtn = document.querySelector(
            '.order-job-sheet-modal .close-btn, .order-form-modal .cancel-btn, .worker-form-modal .cancel-btn, .stock-close-circle-btn, .btn-modern-close, .android-dialog .btn-secondary, .modal-backdrop .btn-secondary, .modal-backdrop .btn-close, .modal-backdrop .close-btn, .btn-modal-close'
          );
          if (openModalCloseBtn) {
            openModalCloseBtn.click();
            return;
          }

          // 4. Priority 2: From any page other than home, go directly back to Home
          if (currentPage !== 'home') {
            navStackRef.current = ['home'];
            isProgrammaticHashRef.current = true;
            setCurrentPage('home');
            window.location.hash = '#home';
            setTimeout(() => {
              isProgrammaticHashRef.current = false;
            }, 80);
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
          }

          // 5. Priority 3: At root Home screen - Double-tap back within 2 seconds to exit app
          const now = Date.now();
          if (now - lastBackPressTimeRef.current < 2000) {
            CapApp.exitApp();
          } else {
            lastBackPressTimeRef.current = now;
            setSnackbar({
              message: 'Press back again to exit (बाहर निकलने के लिए दोबारा Back दबाएं)',
              type: 'info',
            });
          }
        });
      })
      .then((handle) => {
        backListener = handle;
      })
      .catch(() => { });

    import('@capacitor/status-bar')
      .then(({ StatusBar, Style }) => {
        StatusBar.setStyle({ style: Style.Dark }).catch(() => { });
        StatusBar.setBackgroundColor({ color: '#090e1a' }).catch(() => { });
      })
      .catch(() => { });

    return () => {
      if (backListener && backListener.remove) backListener.remove();
    };
  }, [calcLockEnabled, isCalcUnlocked, isQuickAddOpen, isChangePasswordOpen, isCalcLockModalOpen, currentPage]);

  const navigateTo = (page) => {
    if (page !== currentPage) {
      navStackRef.current.push(page);
    }
    isProgrammaticHashRef.current = true;
    setCurrentPage(page);
    window.location.hash = page === 'home' ? '#home' : `#${page}`;
    setTimeout(() => {
      isProgrammaticHashRef.current = false;
    }, 80);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickAddSave = async (formData) => {
    try {
      await workerService.createWorker(formData);
      setSnackbar({
        message: `Worker "${formData.name}" added successfully!`,
        type: 'success',
      });
      setIsQuickAddOpen(false);
      // Navigate to workers page to see newly added worker
      navigateTo('workers');
    } catch (err) {
      const msg = err.response?.data?.message || 'Error saving worker';
      setSnackbar({ message: msg, type: 'error' });
      throw err;
    }
  };

  const isCalcLocked = calcLockEnabled && !isCalcUnlocked;

  // Hide all direct children of document.body (including #root and any portaled modals) while locked
  useEffect(() => {
    document.body.classList.toggle('calc-locked', isCalcLocked);
    return () => {
      document.body.classList.remove('calc-locked');
    };
  }, [isCalcLocked]);

  if (calcLockChecking && !isCalcLocked) {
    return null;
  }

  const renderAppContent = () => {
    // 1. Splash loading state while verifying existing session
    if (authLoading) {
      return (
        <div className="auth-splash-loading">
          <div className="splash-logo-pulse">
            <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2.2">
              <path d="M10 17h4V5H2v12h3" />
              <path d="M20 17h2v-3.34a4 4 0 0 0-1.17-2.83L19 9h-5v8h1" />
              <circle cx="7.5" cy="17.5" r="2.5" />
              <circle cx="17.5" cy="17.5" r="2.5" />
            </svg>
          </div>
          <div className="splash-pulse-bar"></div>
          <span className="splash-text">Loading Faizan Body Portal...</span>
        </div>
      );
    }

    // 2. Unauthenticated: Show strictly Login screen (no register)
    if (!isAuthenticated) {
      return (
        <>
          <LoginPage onLoginSuccess={() => navigateTo('home')} />
          <Snackbar
            message={snackbar.message}
            type={snackbar.type}
            onClose={() => setSnackbar({ message: '', type: 'info' })}
          />
        </>
      );
    }

    // 3. Authenticated: Render Main App Shell (kept mounted when locked so forms/pages preserve state)
    return (
      <DeleteRequestProvider onNotify={(msg, type) => setSnackbar({ message: msg, type })}>
      <div className="app-root">
      {/* 1. Global Persistent Sticky Header */}
      <AppHeader
        onOpenChangePassword={() => setIsChangePasswordOpen(true)}
        onOpenCalcLockSettings={() => setIsCalcLockModalOpen(true)}
        onLockApp={calcLockEnabled ? handleLockCalculator : null}
        onNotify={(msg, type) => setSnackbar({ message: msg, type })}
        onNavigate={navigateTo}
      />

      {/* 2. Main Page Content Shell */}
      <div className="android-app-shell">
        {currentPage === 'home' && (
          <HomePage
            onNavigate={navigateTo}
            onQuickAddWorker={() => {
              if (isAdmin) setIsQuickAddOpen(true);
            }}
          />
        )}

        {currentPage === 'orders' && (
          <OrdersPage
            onBackToHome={() => navigateTo('home')}
          />
        )}

        {currentPage === 'quotations' && (isAdmin || canAccessModule('quotations')) && (
          <QuotationsPage
            onBackToHome={() => navigateTo('home')}
          />
        )}

        {currentPage === 'stock' && (
          <StockPage
            onBackToHome={() => navigateTo('home')}
          />
        )}

        {currentPage === 'workers' && (
          <WorkersPage
            onBackToHome={() => navigateTo('home')}
            onNavigate={navigateTo}
            onAlertCountChange={handleAlertCountChange}
          />
        )}

        {currentPage === 'truck_accounts' && canAccessModule('truck_accounts') && (
          <TruckAccountPage
            onBackToHome={() => navigateTo('home')}
            onNavigate={navigateTo}
          />
        )}

        {currentPage === 'vyapari' && canAccessModule('vyapari') && (
          <VyapariPage
            onBackToHome={() => navigateTo('home')}
            onNavigate={navigateTo}
          />
        )}

        {currentPage === 'rojmed' && canAccessModule('rojmed') && (
          <RojmedPage
            onBackToHome={() => navigateTo('home')}
          />
        )}

        {currentPage === 'notes' && canAccessModule('notes') && (
          <NotesPage
            onBackToHome={() => navigateTo('home')}
          />
        )}

        {currentPage === 'users' && isAdmin && (
          <UsersPage
            onBackToHome={() => navigateTo('home')}
          />
        )}

        {currentPage === 'backup' && isAdmin && (
          <BackupPage
            onBackToHome={() => navigateTo('home')}
          />
        )}

        {currentPage === 'delete_requests' && (
          <DeleteRequestsPage
            onBackToHome={() => navigateTo('home')}
            onNotify={(msg, type) => setSnackbar({ message: msg, type })}
          />
        )}

        {/* Global Bottom Navigation Bar */}
        <BottomNav
          activeTab={currentPage}
          onTabChange={navigateTo}
          workerCount={workerCount}
          alertCount={alertCount}
          stockCount={stockCount}
          lowStockCount={lowStockCount}
          orderCount={orderCount}
          inProgressOrderCount={inProgressOrderCount}
          incomingOrderCount={incomingOrderCount}
          userCount={userCount}
        />
      </div>

      {/* Quick Add Modal accessible from Home (Admin only) */}
      {isAdmin && (
        <WorkerFormModal
          isOpen={isQuickAddOpen}
          initialData={null}
          onClose={() => setIsQuickAddOpen(false)}
          onSave={handleQuickAddSave}
        />
      )}

      {/* Change Password Modal (Supports Current Password or Email OTP) */}
      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
        onNotify={(msg, type) => setSnackbar({ message: msg, type })}
      />

      {/* GST Calculator Lock Settings Modal (Per-User, Admin can also configure any user) */}
      <CalculatorLockModal
        isOpen={isCalcLockModalOpen}
        onClose={() => setIsCalcLockModalOpen(false)}
        onNotify={(msg, type) => setSnackbar({ message: msg, type })}
        onStatusUpdated={(updated) => {
          const enabled = Boolean(updated?.enabled);
          setCalcLockEnabled(enabled);
          localStorage.setItem('faizanbody_calc_lock_enabled', enabled ? '1' : '0');
          if (enabled) {
            // Keep current session unlocked until tab close / manual lock
            sessionStorage.setItem('faizanbody_calc_unlocked', '1');
            setIsCalcUnlocked(true);
          }
        }}
      />

      {/* Global Snackbar Toast */}
      <Snackbar
        message={snackbar.message}
        type={snackbar.type}
        onClose={() => setSnackbar({ message: '', type: 'info' })}
      />
    </div>
    </DeleteRequestProvider>
    );
  };

  return (
    <>
      <div style={isCalcLocked ? { display: 'none' } : undefined} aria-hidden={isCalcLocked || undefined}>
        {renderAppContent()}
      </div>
      {isCalcLocked &&
        createPortal(
          <div className="gst-calc-overlay">
            <GstCalculatorLock
              onVerifyPin={handleVerifyCalculatorPin}
              onUnlock={handleUnlockCalculator}
            />
          </div>,
          document.body
        )}
    </>
  );
}

export default App;
