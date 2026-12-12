import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../context/AuthContext';
import { DeleteActionButton } from '../common/DeleteActionButton';
import orderService, { getPhotoFullUrl } from '../../services/orderService';
import { capturePhotoFromCamera, pickPhotosFromGallery } from '../../utils/nativeCamera';
import { sharePhoto, sharePhotos } from '../../utils/photoShare';

export function OrderPhotosModal({ isOpen, onClose, order, initialTab = 'work_progress', onOrderUpdated }) {
  const { hasPermission } = useAuth();
  const canPhotos = hasPermission('orders:photos');
  const canPrint = hasPermission('orders:print');

  const [activeTab, setActiveTab] = useState(initialTab);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [activePhotoIndex, setActivePhotoIndex] = useState(null); // For fullscreen preview
  const [sharingPhotoId, setSharingPhotoId] = useState(null);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState(() => new Set());
  const [isSharingBatch, setIsSharingBatch] = useState(false);
  const [sharingStatusText, setSharingStatusText] = useState('');
  const [zoomScale, setZoomScale] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [swipeOffsetX, setSwipeOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isPinching, setIsPinching] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const panStartRef = useRef({ x: 0, y: 0 });
  const swipeStartRef = useRef({ x: 0, y: 0, isSwiping: false });
  const pinchStartDistRef = useRef(0);
  const pinchStartScaleRef = useRef(1);
  const lastTapTimeRef = useRef(0);

  const [deletingPhotoId, setDeletingPhotoId] = useState(null);
  const [isDeletingAll, setIsDeletingAll] = useState(false);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  useEffect(() => {
    setSelectedPhotoIds(new Set());
  }, [order?.id, isOpen, activeTab]);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab || 'work_progress');
      setActivePhotoIndex(null);
      setZoomScale(1);
      setPanOffset({ x: 0, y: 0 });
      setSwipeOffsetX(0);
    }
  }, [isOpen, initialTab]);

  const allPhotos = Array.isArray(order?.photos) ? order.photos : [];
  const workProgressPhotos = allPhotos.filter((p) => !p?.photoType || p.photoType === 'work_progress');
  const referenceDesignPhotos = allPhotos.filter((p) => p?.photoType === 'reference_design');
  const activeTabPhotos = activeTab === 'reference_design' ? referenceDesignPhotos : workProgressPhotos;
  // Latest photos first so newest photo is at the top
  const sortedPhotos = [...activeTabPhotos].reverse();

  const goToPrevPhoto = (e) => {
    e?.stopPropagation();
    if (activePhotoIndex === null || activePhotoIndex <= 0) return;
    setActivePhotoIndex(activePhotoIndex - 1);
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    setSwipeOffsetX(0);
  };

  const goToNextPhoto = (e) => {
    e?.stopPropagation();
    if (activePhotoIndex === null || activePhotoIndex >= sortedPhotos.length - 1) return;
    setActivePhotoIndex(activePhotoIndex + 1);
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    setSwipeOffsetX(0);
  };

  // Handle ESC & ArrowLeft/ArrowRight keys in fullscreen photo view
  useEffect(() => {
    if (activePhotoIndex === null) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleCloseLightbox();
      } else if (e.key === 'ArrowLeft') {
        goToPrevPhoto();
      } else if (e.key === 'ArrowRight') {
        goToNextPhoto();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activePhotoIndex, sortedPhotos.length]);

  const handleCloseLightbox = () => {
    setActivePhotoIndex(null);
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    setSwipeOffsetX(0);
  };

  const handleResetZoom = () => {
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
  };

  const handleZoomIn = (e) => {
    e?.stopPropagation();
    setZoomScale((prev) => Math.min(Number((prev + 0.5).toFixed(1)), 4));
  };

  const handleZoomOut = (e) => {
    e?.stopPropagation();
    setZoomScale((prev) => {
      const next = Math.max(Number((prev - 0.5).toFixed(1)), 1);
      if (next === 1) setPanOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const handleDoubleClick = (e) => {
    e.stopPropagation();
    if (zoomScale > 1) {
      handleResetZoom();
    } else {
      setZoomScale(2);
      setPanOffset({ x: 0, y: 0 });
    }
  };

  const handleWheel = (e) => {
    e.preventDefault();
    if (e.deltaY < 0) {
      setZoomScale((prev) => Math.min(Number((prev + 0.25).toFixed(2)), 4));
    } else {
      setZoomScale((prev) => {
        const next = Math.max(Number((prev - 0.25).toFixed(2)), 1);
        if (next === 1) setPanOffset({ x: 0, y: 0 });
        return next;
      });
    }
  };

  const handleMouseDown = (e) => {
    if (zoomScale <= 1) return;
    e.preventDefault();
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    panStartRef.current = { ...panOffset };
  };

  const handleMouseMove = (e) => {
    if (!isDragging || zoomScale <= 1) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPanOffset({
      x: panStartRef.current.x + dx,
      y: panStartRef.current.y + dy,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleTouchStart = (e) => {
    if (e.touches.length === 2) {
      setIsPinching(true);
      swipeStartRef.current.isSwiping = false;
      setSwipeOffsetX(0);
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      pinchStartDistRef.current = dist;
      pinchStartScaleRef.current = zoomScale;
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapTimeRef.current < 300) {
        handleDoubleClick(e);
        lastTapTimeRef.current = 0;
        return;
      }
      lastTapTimeRef.current = now;

      if (zoomScale > 1) {
        setIsDragging(true);
        dragStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        panStartRef.current = { ...panOffset };
      } else {
        swipeStartRef.current = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          isSwiping: true,
        };
      }
    }
  };

  const handleTouchMove = (e) => {
    if (e.touches.length === 2 && isPinching) {
      e.preventDefault();
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (pinchStartDistRef.current > 0) {
        const factor = dist / pinchStartDistRef.current;
        const newScale = Math.min(Math.max(pinchStartScaleRef.current * factor, 1), 4);
        setZoomScale(Number(newScale.toFixed(2)));
        if (newScale <= 1) {
          setPanOffset({ x: 0, y: 0 });
        }
      }
    } else if (e.touches.length === 1 && isDragging && zoomScale > 1) {
      e.preventDefault();
      const dx = e.touches[0].clientX - dragStartRef.current.x;
      const dy = e.touches[0].clientY - dragStartRef.current.y;
      setPanOffset({
        x: panStartRef.current.x + dx,
        y: panStartRef.current.y + dy,
      });
    } else if (e.touches.length === 1 && swipeStartRef.current.isSwiping && zoomScale <= 1) {
      const dx = e.touches[0].clientX - swipeStartRef.current.x;
      const dy = e.touches[0].clientY - swipeStartRef.current.y;
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
        e.preventDefault();
        const atStart = activePhotoIndex === 0 && dx > 0;
        const atEnd = activePhotoIndex === sortedPhotos.length - 1 && dx < 0;
        setSwipeOffsetX(atStart || atEnd ? dx * 0.25 : dx);
      }
    }
  };

  const handleTouchEnd = (e) => {
    if (e.touches.length < 2) {
      setIsPinching(false);
    }
    if (e.touches.length === 0) {
      setIsDragging(false);
      if (swipeStartRef.current.isSwiping && zoomScale <= 1) {
        if (swipeOffsetX < -50 && activePhotoIndex < sortedPhotos.length - 1) {
          goToNextPhoto();
        } else if (swipeOffsetX > 50 && activePhotoIndex > 0) {
          goToPrevPhoto();
        } else {
          setSwipeOffsetX(0);
        }
      }
      swipeStartRef.current.isSwiping = false;
    }
  };

  if (!isOpen || !order) return null;

  const photos = activeTabPhotos;

  const uploadFileList = async (files) => {
    if (!files || files.length === 0) return;
    setIsUploading(true);
    setUploadError('');
    try {
      const res = await orderService.uploadPhotos(order.id, files, activeTab);
      if (res?.data && onOrderUpdated) {
        onOrderUpdated(res.data);
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    } catch (err) {
      setUploadError(err.response?.data?.message || err.message || 'Photo upload failed. Please try again.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileChange = async (e) => {
    const files = e.target.files;
    await uploadFileList(files);
  };

  const handleCameraTrigger = async () => {
    try {
      const files = await capturePhotoFromCamera();
      if (files && files.length > 0) {
        await uploadFileList(files);
      }
    } catch {
      cameraInputRef.current?.click();
    }
  };

  const handleGalleryTrigger = async () => {
    try {
      const files = await pickPhotosFromGallery();
      if (files && files.length > 0) {
        await uploadFileList(files);
      }
    } catch {
      fileInputRef.current?.click();
    }
  };

  const handleDeletePhoto = async (photoId, e) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this photo? (क्या आप वाकई यह फोटो हटाना चाहते हैं?)')) {
      return;
    }

    setDeletingPhotoId(photoId);
    try {
      const res = await orderService.deletePhoto(order.id, photoId);
      if (res?.data && onOrderUpdated) {
        onOrderUpdated(res.data);
      }
      if (activePhotoIndex !== null) {
        setActivePhotoIndex(null);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete photo');
    } finally {
      setDeletingPhotoId(null);
    }
  };

  const handleDeleteAllPhotos = async () => {
    if (!photos || photos.length === 0) return;
    const tabLabel = activeTab === 'reference_design' ? 'કેવું કરવાનું છે (Design)' : 'કામ કેટલું થયું (Work Done)';
    if (
      !window.confirm(
        `Are you sure you want to delete all ${photos.length} "${tabLabel}" photos?`
      )
    ) {
      return;
    }

    setIsDeletingAll(true);
    try {
      const res = await orderService.deleteAllPhotos(order.id, activeTab);
      if (res?.data && onOrderUpdated) {
        onOrderUpdated(res.data);
      }
      setActivePhotoIndex(null);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete all photos');
    } finally {
      setIsDeletingAll(false);
    }
  };


  const toggleSelectPhoto = (photoKey, e) => {
    e?.stopPropagation();
    setSelectedPhotoIds((prev) => {
      const next = new Set(prev);
      if (next.has(photoKey)) {
        next.delete(photoKey);
      } else {
        next.add(photoKey);
      }
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedPhotoIds.size === sortedPhotos.length) {
      setSelectedPhotoIds(new Set());
    } else {
      setSelectedPhotoIds(new Set(sortedPhotos.map((p, idx) => p.id || p.key || p.url || idx)));
    }
  };

  const handleShareBatch = async () => {
    if (!sortedPhotos || sortedPhotos.length === 0) return;

    let targetPhotos = [];
    if (selectedPhotoIds.size > 0) {
      targetPhotos = sortedPhotos.filter((p, idx) => selectedPhotoIds.has(p.id || p.key || p.url || idx));
    } else {
      // If none selected, share the latest photo
      targetPhotos = [sortedPhotos[0]];
    }

    if (targetPhotos.length === 0) return;

    setIsSharingBatch(true);
    setSharingStatusText(`Preparing ${targetPhotos.length} photo${targetPhotos.length > 1 ? 's' : ''}...`);

    try {
      await sharePhotos({
        photos: targetPhotos.map((p) => ({
          ...p,
          url: getPhotoFullUrl(p.url),
          truckNo: order.truck_chassis_no,
          ownerName: order.owner_name,
        })),
        truckNo: order.truck_chassis_no,
        ownerName: order.owner_name,
        onProgress: (current, total) => {
          setSharingStatusText(`${current}/${total}`);
        },
      });
    } catch (err) {
      console.error('Failed to share photos:', err);
    } finally {
      setIsSharingBatch(false);
      setSharingStatusText('');
    }
  };

  const handleShareSinglePhoto = async (photo, e) => {
    e?.stopPropagation();
    if (!photo) return;
    try {
      setSharingPhotoId(photo.id || 'active');
      const url = getPhotoFullUrl(photo.url);
      await sharePhotos({
        photos: [{ ...photo, url, truckNo: order.truck_chassis_no, ownerName: order.owner_name }],
        truckNo: order.truck_chassis_no,
        shadeNo: order.shade_no,
        ownerName: order.owner_name,
      });
    } catch (err) {
      console.error('Failed to share photo:', err);
    } finally {
      setSharingPhotoId(null);
    }
  };

  return (
    <div className="order-photos-overlay" onClick={onClose}>
      <div className="order-photos-modal" onClick={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div className="order-photos-header">
          <div className="photos-header-info">
            <div className="photos-header-badge">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <polyline points="21 15 16 10 5 21" />
              </svg>
              <span>Work Photos ({allPhotos.length})</span>
            </div>
            <h3
              className="photos-order-title"
              title={`${order.truck_chassis_no || order.order_no || 'Order'}${order.owner_name ? ` • ${order.owner_name}` : ''}`}
            >
              <span className="truck-no-title">{order.truck_chassis_no || order.order_no}</span>
              {order.owner_name && <span className="photos-owner-sub"> • {order.owner_name}</span>}
            </h3>
          </div>

          <button
            type="button"
            className="photos-close-btn"
            onClick={onClose}
            title="Close"
            aria-label="Close photos modal"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* 2 Photo Type Tabs */}
        <div className="order-photos-tabs">
          <button
            type="button"
            className={`order-photos-tab-btn ${activeTab === 'work_progress' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('work_progress');
              setActivePhotoIndex(null);
            }}
          >
            <span>કામ કેટલું થયું (Work Done)</span>
            <span className="tab-count-pill">{workProgressPhotos.length}</span>
          </button>
          <button
            type="button"
            className={`order-photos-tab-btn ${activeTab === 'reference_design' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('reference_design');
              setActivePhotoIndex(null);
            }}
          >
            <span>કેવું કરવાનું છે (Design)</span>
            <span className="tab-count-pill">{referenceDesignPhotos.length}</span>
          </button>
        </div>

        {/* Upload Action Area */}
        <div className="order-photos-upload-area">
          {/* Direct Camera Input for Mobile & Capacitor */}
          <input
            type="file"
            ref={cameraInputRef}
            onChange={handleFileChange}
            accept="image/*"
            capture="environment"
            style={{ display: 'none' }}
          />

          {/* Gallery / File Picker Input */}
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            multiple
            accept="image/*"
            style={{ display: 'none' }}
          />

          {(canPhotos || (canPrint && photos.length > 0)) && (
            <div className="order-photos-actions-row">
              {/* Direct Camera Button */}
              {canPhotos && (
                <button
                  type="button"
                  className="photos-camera-btn"
                  onClick={handleCameraTrigger}
                  disabled={isUploading || isDeletingAll}
                  title="Click photo directly from camera"
                >
                  {isUploading ? (
                    <>
                      <span className="photos-spinner"></span>
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                        <circle cx="12" cy="13" r="4" />
                      </svg>
                      <span>Camera</span>
                    </>
                  )}
                </button>
              )}

              {/* Gallery Upload Button */}
              {canPhotos && (
                <button
                  type="button"
                  className="photos-upload-trigger-btn"
                  onClick={handleGalleryTrigger}
                  disabled={isUploading || isDeletingAll}
                  title="Upload photos from gallery"
                >
                  {isUploading ? (
                    <>
                      <span className="photos-spinner"></span>
                      <span>Uploading...</span>
                    </>
                  ) : (
                    <>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6">
                        <line x1="12" y1="5" x2="12" y2="19" />
                        <line x1="5" y1="12" x2="19" y2="12" />
                      </svg>
                      <span>Upload</span>
                    </>
                  )}
                </button>
              )}

              {canPrint && photos.length > 0 && (
                <button
                  type="button"
                  className="photos-share-latest-btn"
                  onClick={handleShareBatch}
                  disabled={isSharingBatch || sharingPhotoId !== null}
                  title={
                    selectedPhotoIds.size > 0
                      ? `चुने हुए ${selectedPhotoIds.size} फोटो WhatsApp पर शेयर करें`
                      : 'लेटेस्ट फोटो WhatsApp पर शेयर करें'
                  }
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                  </svg>
                  <span>
                    {isSharingBatch
                      ? (sharingStatusText || 'Sharing...')
                      : selectedPhotoIds.size > 0
                      ? `Share (${selectedPhotoIds.size})`
                      : 'Share'}
                  </span>
                </button>
              )}

              {canPhotos && photos.length > 0 && (
                <button
                  type="button"
                  className="photos-delete-all-btn"
                  onClick={handleDeleteAllPhotos}
                  disabled={isDeletingAll || isUploading || isSharingBatch}
                  title="Delete all photos for this order"
                >
                  {isDeletingAll ? (
                    <span className="mini-spinner-danger"></span>
                  ) : (
                    <>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        <line x1="10" y1="11" x2="10" y2="17" />
                        <line x1="14" y1="11" x2="14" y2="17" />
                      </svg>
                      <span>Delete All</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {uploadError && <div className="photos-error-banner">{uploadError}</div>}

          {/* Selection Sub-Toolbar for Multi-Photo Sharing */}
          {sortedPhotos.length > 0 && (
            <div className="photos-selection-toolbar">
              <button
                type="button"
                className={`btn-select-all-pill ${selectedPhotoIds.size === sortedPhotos.length ? 'all-selected' : ''}`}
                onClick={handleSelectAll}
                title={selectedPhotoIds.size === sortedPhotos.length ? 'Deselect all photos' : 'Select all photos'}
              >
                <span className="select-pill-checkbox">
                  {selectedPhotoIds.size === sortedPhotos.length ? '✓' : ''}
                </span>
                <span>
                  {selectedPhotoIds.size === sortedPhotos.length
                    ? 'Deselect All'
                    : `Select All (${sortedPhotos.length})`}
                </span>
              </button>

              <div className="selection-status-badge">
                {selectedPhotoIds.size > 0 ? (
                  <span className="selection-count-text">
                    <strong>{selectedPhotoIds.size}</strong> of {sortedPhotos.length} selected
                  </span>
                ) : (
                  <span className="selection-hint-text">Select multiple to share</span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Photos Grid Content */}
        <div className="order-photos-content">
          {sortedPhotos.length === 0 ? (
            <div className="order-photos-empty">
              <div className="empty-photo-icon">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.6">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                  <circle cx="8.5" cy="8.5" r="1.5" />
                  <polyline points="21 15 16 10 5 21" />
                </svg>
              </div>
              <h4>No Photos Uploaded Yet</h4>
              <p>Work order progress ki photos upload karein taaki yaha preview aur record rahe.</p>
              {canPhotos && (
                <button
                  type="button"
                  className="btn-upload-first"
                  onClick={() => fileInputRef.current?.click()}
                >
                  + Select Photos
                </button>
              )}
            </div>
          ) : (
            <div className="order-photos-grid">
              {sortedPhotos.map((photo, index) => {
                const fullUrl = getPhotoFullUrl(photo.url);
                const isLatest = index === 0; // Newest photo is first at the top
                const photoKey = photo.id || photo.key || photo.url || index;
                const isSelected = selectedPhotoIds.has(photoKey);
                const uploadDate = photo.createdAt
                  ? new Date(photo.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '';

                return (
                  <div
                    key={photoKey}
                    className={`order-photo-card ${isLatest ? 'is-latest' : ''} ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => setActivePhotoIndex(index)}
                  >
                    <div className="photo-thumb-wrapper">
                      <img
                        src={fullUrl}
                        alt={photo.originalName || `Work photo ${index + 1}`}
                        className="photo-thumb-img"
                        loading="lazy"
                      />

                      {/* Selection Checkbox on top-left of each photo */}
                      <button
                        type="button"
                        className={`photo-card-select-btn ${isSelected ? 'is-selected' : ''}`}
                        onClick={(e) => toggleSelectPhoto(photoKey, e)}
                        title={isSelected ? 'Deselect photo' : 'Select photo to share'}
                        aria-label={isSelected ? 'Deselect photo' : 'Select photo to share'}
                      >
                        {isSelected ? (
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        ) : (
                          <span className="select-circle-empty"></span>
                        )}
                      </button>
                      
                      {/* Latest badge on top left */}
                      {isLatest && <span className="latest-photo-tag has-select">Latest</span>}

                      {/* WhatsApp Share button on photo */}
                      {canPrint && (
                        <button
                          type="button"
                          className="photo-card-share-overlay-btn"
                          onClick={(e) => handleShareSinglePhoto(photo, e)}
                          disabled={sharingPhotoId === photo.id}
                          title="यह फोटो WhatsApp पर शेयर करें"
                          aria-label="Share photo"
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                          </svg>
                        </button>
                      )}

                      {/* Delete button directly over the photo on top right */}
                      <DeleteActionButton
                        permission="orders:photos"
                        module="work_order_photo"
                        entityId={order.id}
                        entityMeta={{ photoId: photo.id }}
                        entityLabel={`Order #${order.order_no || order.id} Photo`}
                        entitySnapshot={{ order_no: order.order_no, photo_id: photo.id }}
                        onDirectDelete={(e) => handleDeletePhoto(photo.id, e)}
                        className="photo-card-delete-overlay-btn"
                        title="Delete this photo"
                        requestTitle="Request Admin to Delete Photo"
                        requestChildren="📩"
                      >
                        {deletingPhotoId === photo.id ? (
                          <span className="mini-spinner"></span>
                        ) : (
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                            <line x1="10" y1="11" x2="10" y2="17" />
                            <line x1="14" y1="11" x2="14" y2="17" />
                          </svg>
                        )}
                      </DeleteActionButton>

                      {/* Date badge directly over the photo at bottom */}
                      {uploadDate && (
                        <span className="photo-card-date-overlay">
                          {uploadDate}
                        </span>
                      )}

                      <div className="photo-card-overlay">
                        <span className="zoom-hint">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                            <circle cx="11" cy="11" r="8" />
                            <line x1="21" y1="21" x2="16.65" y2="16.65" />
                            <line x1="11" y1="8" x2="11" y2="14" />
                            <line x1="8" y1="11" x2="14" y2="11" />
                          </svg>
                          View Full
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Fullscreen Lightbox Preview with Portal, Responsive Back Button & Safe-Area Zoom Controls */}
        {activePhotoIndex !== null && sortedPhotos[activePhotoIndex] && createPortal(
          <div className="order-photo-lightbox" onClick={handleCloseLightbox}>
            <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
              {/* Top Floating Controls Bar */}
              <div className="lightbox-top-bar">
                {/* Left: Prominent Back Button (Responsive for mobile & touch) */}
                <div className="lightbox-top-left">
                  <button
                    type="button"
                    className="lightbox-back-btn lightbox-close"
                    onClick={handleCloseLightbox}
                    title="Back to photos (वापस जाएं)"
                    aria-label="Back"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="19" y1="12" x2="5" y2="12" />
                      <polyline points="12 19 5 12 12 5" />
                    </svg>
                    <span className="lightbox-back-label">Back</span>
                  </button>
                  <span className="lightbox-counter-pill">
                    {activePhotoIndex + 1}/{sortedPhotos.length}
                  </span>
                </div>

                {/* Center: Zoom Controls */}
                <div className="lightbox-zoom-toolbar">
                  <button
                    type="button"
                    className="lightbox-tool-btn"
                    onClick={handleZoomOut}
                    disabled={zoomScale <= 1}
                    title="Zoom Out (-)"
                    aria-label="Zoom out"
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                      <line x1="8" y1="11" x2="14" y2="11" />
                    </svg>
                  </button>

                  <button
                    type="button"
                    className="lightbox-zoom-level-badge"
                    onClick={handleResetZoom}
                    title="Click to reset (100%)"
                  >
                    {Math.round(zoomScale * 100)}%
                  </button>

                  <button
                    type="button"
                    className="lightbox-tool-btn"
                    onClick={handleZoomIn}
                    disabled={zoomScale >= 4}
                    title="Zoom In (+)"
                    aria-label="Zoom in"
                  >
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <circle cx="11" cy="11" r="8" />
                      <line x1="21" y1="21" x2="16.65" y2="16.65" />
                      <line x1="11" y1="8" x2="11" y2="14" />
                      <line x1="8" y1="11" x2="14" y2="11" />
                    </svg>
                  </button>

                  {zoomScale > 1 && (
                    <button
                      type="button"
                      className="lightbox-tool-btn reset-btn"
                      onClick={handleResetZoom}
                      title="Reset / Fit (100%)"
                      aria-label="Reset zoom"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                        <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                        <path d="M3 3v5h5" />
                      </svg>
                    </button>
                  )}
                </div>

                {/* Right: Actions (WhatsApp Share + Close X) */}
                <div className="lightbox-right-tools">
                  {canPrint && (
                    <button
                      type="button"
                      className="lightbox-share-btn"
                      onClick={() => handleShareSinglePhoto(sortedPhotos[activePhotoIndex])}
                      title="यह फोटो WhatsApp पर शेयर करें"
                      aria-label="Share photo"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                      </svg>
                      <span className="lightbox-share-label">WhatsApp</span>
                    </button>
                  )}

                  {/* Close Button */}
                  <button
                    type="button"
                    className="lightbox-close-circle lightbox-close"
                    onClick={handleCloseLightbox}
                    title="Close Full View (बंद करें)"
                    aria-label="Close"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>
              </div>

              {/* Zoomable & Pannable Image Stage (Double-tap, Pinch or Drag) */}
              <div
                className="lightbox-image-stage"
                onWheel={handleWheel}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onDoubleClick={handleDoubleClick}
                style={{
                  cursor: zoomScale > 1 ? (isDragging ? 'grabbing' : 'grab') : 'default',
                  touchAction: 'none',
                }}
              >
                <img
                  src={getPhotoFullUrl(sortedPhotos[activePhotoIndex].url)}
                  alt={sortedPhotos[activePhotoIndex].originalName || 'Work photo full'}
                  className="lightbox-full-img"
                  style={{
                    transform: `translate3d(${zoomScale > 1 ? panOffset.x : swipeOffsetX}px, ${zoomScale > 1 ? panOffset.y : 0}px, 0) scale(${zoomScale})`,
                    transition: isDragging || isPinching || swipeOffsetX !== 0 ? 'none' : 'transform 0.2s ease-out',
                    userSelect: 'none',
                    WebkitUserDrag: 'none',
                  }}
                  draggable={false}
                />

                {zoomScale <= 1 && sortedPhotos.length > 1 && activePhotoIndex > 0 && (
                  <button
                    type="button"
                    className="lightbox-nav-btn lightbox-nav-prev"
                    onClick={goToPrevPhoto}
                    title="Previous Photo"
                    aria-label="Previous photo"
                  >
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="15 18 9 12 15 6" />
                    </svg>
                  </button>
                )}

                {zoomScale <= 1 && sortedPhotos.length > 1 && activePhotoIndex < sortedPhotos.length - 1 && (
                  <button
                    type="button"
                    className="lightbox-nav-btn lightbox-nav-next"
                    onClick={goToNextPhoto}
                    title="Next Photo"
                    aria-label="Next photo"
                  >
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </button>
                )}
              </div>

              {/* Bottom Caption Pill */}
              <div className="lightbox-caption">
                <span>Photo {activePhotoIndex + 1} of {sortedPhotos.length}</span>
                {sortedPhotos[activePhotoIndex].createdAt && (
                  <span> • {new Date(sortedPhotos[activePhotoIndex].createdAt).toLocaleString('en-IN')}</span>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
      </div>
    </div>
  );
}

export default OrderPhotosModal;
