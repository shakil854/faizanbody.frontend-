import React, { useState, useRef } from 'react';
import { calculateOrderProgress } from './orderConstants';
import orderService, { getPhotoFullUrl } from '../../services/orderService';
import { capturePhotoFromCamera, pickPhotosFromGallery } from '../../utils/nativeCamera';
import { sharePhoto } from '../../utils/photoShare';
import { useAuth } from '../../context/AuthContext';
import { DeleteActionButton } from '../common/DeleteActionButton';

export const OrderCard = React.memo(function OrderCard({
  order,
  onOpen,
  onViewJobSheet,
  onDelete,
  onViewPhotos,
  onOrderUpdated,
}) {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('orders:edit');
  const canDelete = hasPermission('orders:delete');
  const canPhotos = hasPermission('orders:photos');
  const canPrint = hasPermission('orders:print');

  const { total, done } = calculateOrderProgress(order);
  const isCompleted = order.status === 'Completed' || (total > 0 && done === total);
  const isInProgress = !isCompleted && order.status !== 'Incoming' && order.status !== 'Cancelled';
  const hasShadeNo = Boolean(order.shade_no && String(order.shade_no).trim());
  const [uploadingType, setUploadingType] = useState(null);
  const [sharingPhotoType, setSharingPhotoType] = useState(null);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const uploadTargetTypeRef = useRef('work_progress');

  const allPhotos = Array.isArray(order.photos) ? order.photos : [];
  const workProgressPhotos = allPhotos.filter((p) => !p?.photoType || p.photoType === 'work_progress');
  const referenceDesignPhotos = allPhotos.filter((p) => p?.photoType === 'reference_design');

  const handleShareLatestPhoto = async (e, photo, type) => {
    e?.stopPropagation();
    if (!photo) return;
    try {
      setSharingPhotoType(type);
      const url = getPhotoFullUrl(photo.url);
      await sharePhoto({
        photoUrl: url,
        photo,
        truckNo: order.truck_chassis_no,
        shadeNo: order.shade_no,
        ownerName: order.owner_name,
      });
    } catch (err) {
      console.error('Error sharing photo:', err);
    } finally {
      setSharingPhotoType(null);
    }
  };

  const formatPhotoDate = (photo) => {
    if (!photo) return '';
    if (photo.createdAt) {
      try {
        const d = new Date(photo.createdAt);
        if (!isNaN(d.getTime())) {
          return d.toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          });
        }
      } catch { }
    }
    const match = (photo.id || photo.key || '').match(/(\d{10,13})/);
    if (match) {
      try {
        const ts = Number(match[1]);
        const d = new Date(ts);
        if (!isNaN(d.getTime()) && d.getFullYear() > 2020) {
          return d.toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          });
        }
      } catch { }
    }
    return '';
  };

  const cleanPhone = order.mobile_number ? String(order.mobile_number).replace(/[^0-9]/g, '') : '';
  const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

  const handleCall = (e) => {
    e.stopPropagation();
    if (!cleanPhone) return;
    window.location.href = `tel:${cleanPhone}`;
  };

  const handleWhatsApp = (e) => {
    e.stopPropagation();
    if (!cleanPhone) return;
    const waNativeUrl = `whatsapp://send?phone=${waPhone}`;
    const waWebUrl = `https://wa.me/${waPhone}`;

    try {
      window.location.href = waNativeUrl;
      setTimeout(() => {
        if (!document.hidden) {
          window.open(waWebUrl, '_blank');
        }
      }, 500);
    } catch {
      window.open(waWebUrl, '_blank');
    }
  };

  // Avatar initials from owner name or truck chassis number
  const getInitials = () => {
    if (order.owner_name) {
      const parts = order.owner_name.trim().split(/\s+/);
      return parts.length >= 2
        ? (parts[0][0] + parts[1][0]).toUpperCase()
        : order.owner_name.slice(0, 2).toUpperCase();
    }
    if (order.truck_chassis_no) {
      const clean = order.truck_chassis_no.replace(/[^a-zA-Z0-9]/g, '');
      return clean.slice(0, 2).toUpperCase() || 'TR';
    }
    return 'WO';
  };

  const uploadFileList = async (files, photoType = uploadTargetTypeRef.current) => {
    if (!files || files.length === 0) return;
    setUploadingType(photoType);
    try {
      const res = await orderService.uploadPhotos(order.id, files, photoType);
      if (res?.data && onOrderUpdated) {
        onOrderUpdated(res.data);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Photo upload failed');
    } finally {
      setUploadingType(null);
    }
  };

  const handleQuickUpload = async (e) => {
    const files = e.target.files;
    await uploadFileList(files, uploadTargetTypeRef.current);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const handleCameraTrigger = async (e, photoType = 'work_progress') => {
    e.stopPropagation();
    uploadTargetTypeRef.current = photoType;
    try {
      const files = await capturePhotoFromCamera();
      if (files && files.length > 0) {
        await uploadFileList(files, photoType);
      }
    } catch {
      cameraInputRef.current?.click();
    }
  };

  const handleGalleryTrigger = async (e, photoType = 'work_progress') => {
    e.stopPropagation();
    uploadTargetTypeRef.current = photoType;
    try {
      const files = await pickPhotosFromGallery();
      if (files && files.length > 0) {
        await uploadFileList(files, photoType);
      }
    } catch {
      fileInputRef.current?.click();
    }
  };

  const photoSlots = [
    {
      type: 'work_progress',
      title: 'કામ કેટલું થયું',
      subtitle: 'Work Done',
      slotPhotos: workProgressPhotos,
      badgeClass: 'slot-badge-progress',
    },
    {
      type: 'reference_design',
      title: 'કેવું કરવાનું છે',
      subtitle: 'Work Design',
      slotPhotos: referenceDesignPhotos,
      badgeClass: 'slot-badge-design',
    },
  ];

  return (
    <div
      className={`worker-card luxury-worker-card ${isCompleted ? 'order-card-completed' : ''}`}
      onClick={() => onOpen(order, 'view')}
      role="button"
      tabIndex={0}
      title="Click to view work order details"
    >
      {/* Hidden file input for quick card upload (Gallery) */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleQuickUpload}
        multiple
        accept="image/*"
        style={{ display: 'none' }}
        onClick={(e) => e.stopPropagation()}
      />

      {/* Hidden file input for direct mobile camera click */}
      <input
        type="file"
        ref={cameraInputRef}
        onChange={handleQuickUpload}
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onClick={(e) => e.stopPropagation()}
      />

      {/* Header Matching WorkerCard Header */}
      <div className="worker-card-header">
        <div className="worker-profile">
          <div
            className="worker-avatar luxury-avatar"
            style={{ background: 'linear-gradient(145deg, #1e3a8a 0%, #1d4ed8 60%, #2563eb 100%)' }}
          >
            <span className="avatar-initials">{getInitials()}</span>
          </div>
          <div className="worker-meta">
            <h4 className="worker-name">{order.owner_name || order.truck_chassis_no || order.order_no || 'Truck Order'}</h4>
            <div className="worker-status-subrow">
              <span className="worker-status-indicator">
                {isCompleted ? (
                  <span className="relieved-dot-pill" style={{ color: '#059669', fontWeight: 700 }}>
                    <span className="pulse-indicator" style={{ background: '#059669', boxShadow: '0 0 0 2px rgba(5, 150, 105, 0.25)' }}></span>
                    Completed
                  </span>
                ) : order.status === 'Incoming' ? (
                  <span className="incoming-dot-pill">
                    <span className="pulse-indicator pulse-incoming"></span>
                    Incoming
                  </span>
                ) : order.status === 'Cancelled' ? (
                  <span className="cancelled-dot-pill">
                    <span className="pulse-indicator pulse-cancelled"></span>
                    Cancelled
                  </span>
                ) : (
                  <span className="active-dot-pill">
                    <span className="pulse-indicator"></span>
                    {order.status || 'In Progress'}
                  </span>
                )}
              </span>

              <span
                className={`card-shade-pill ${isInProgress && hasShadeNo ? 'shade-highlighted' : ''}`}
                title={`Shade No: ${order.shade_no || 'Not set'}`}
              >
                <span className="shade-pill-dot"></span>
                <span>Shade: {order.shade_no || '—'}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Action Buttons: Jobsheet, Edit & Delete */}
        <div className="card-actions" onClick={(e) => e.stopPropagation()}>
            {canPrint && (
              <button
                type="button"
                className="action-btn jobsheet-card-btn"
                onClick={() => onViewJobSheet && onViewJobSheet(order)}
                title="View Job Sheet, Print PDF Slips & WhatsApp"
                aria-label={`View Job Sheet for ${order.owner_name || order.truck_chassis_no || 'order'}`}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <line x1="16" y1="13" x2="8" y2="13" />
                  <line x1="16" y1="17" x2="8" y2="17" />
                </svg>
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                className="action-btn edit-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen(order, 'edit');
                }}
                title="Edit Order Details"
                aria-label={`Edit ${order.owner_name || order.truck_chassis_no || 'order'}`}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M11 4H4a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
              </button>
            )}
            <DeleteActionButton
              permission="orders:delete"
              module="work_order"
              entityId={order.id}
              entityLabel={`Order #${order.order_no || order.id} - ${order.owner_name || order.truck_chassis_no || ''}`}
              entitySnapshot={{
                order_no: order.order_no,
                owner_name: order.owner_name,
                truck_chassis_no: order.truck_chassis_no,
                status: order.status,
              }}
              onDirectDelete={() => onDelete(order)}
              className="action-btn delete-btn"
              title="Delete Order"
              requestTitle="Request Admin to Delete Order"
              requestChildren="📩"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                <line x1="10" y1="11" x2="10" y2="17" />
                <line x1="14" y1="11" x2="14" y2="17" />
              </svg>
            </DeleteActionButton>
          </div>
      </div>

      {/* Truck / Chassis Badge Row */}
      {order.truck_chassis_no && (
        <div className="order-owner-badge-row" title={`Truck: ${order.truck_chassis_no}`}>
          <div className="order-owner-icon-wrap">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 17h4V5H2v12h3" />
              <path d="M20 17h2v-3.34a4 4 0 0 0-1.17-2.83L19 9h-5v8h1" />
              <circle cx="7.5" cy="17.5" r="2.5" />
              <circle cx="17.5" cy="17.5" r="2.5" />
            </svg>
          </div>
          <span className="order-owner-tag">TRUCK:</span>
          <span className="order-owner-text">{order.truck_chassis_no}</span>
        </div>
      )}

      {/* Customer Mobile & Direct Call / WhatsApp Actions */}
      {order.mobile_number && (
        <div
          className="worker-contact-row order-contact-row"
          style={{ marginBottom: '0.5rem' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="contact-mobile-link">
            <span className="phone-icon-pill">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
            </span>
            <span className="mobile-number-text">{order.mobile_number}</span>
          </div>

          <div className="contact-quick-actions">
            <button
              type="button"
              className="quick-contact-btn quick-call-btn"
              title={`Call ${order.owner_name || order.truck_chassis_no || 'Customer'}`}
              onClick={handleCall}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
              Call
            </button>
            {cleanPhone && (
              <button
                type="button"
                className="quick-contact-btn quick-whatsapp-btn"
                title={`WhatsApp ${order.owner_name || order.truck_chassis_no || 'Customer'}`}
                onClick={handleWhatsApp}
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                </svg>
                WhatsApp
              </button>
            )}
          </div>
        </div>
      )}

      {/* Dates Grid: ENTRY DATE & DELIVERY DATE */}
      <div className="worker-dates-grid luxury-dates-grid">
        {/* Entry Date */}
        <div className="date-item coming-date-box" title={`Entry Date: ${order.entry_date || order.order_date || 'N/A'}`}>
          <div className="date-icon-circle coming-icon-bg">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </div>
          <div className="date-content">
            <span className="date-label">ENTRY DATE</span>
            <span className="date-value" title={order.entry_date || order.order_date || '—'}>
              {order.entry_date || order.order_date || '—'}
            </span>
          </div>
        </div>

        {/* Delivery Date */}
        <div className="date-item delivery-date-box" title={`Delivery Date: ${order.delivery_date || 'Not set'}`}>
          <div className="date-icon-circle delivery-icon-bg">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
              <path d="M9 16l2 2 4-4" />
            </svg>
          </div>
          <div className="date-content">
            <span className="date-label">DELIVERY DATE</span>
            <span className="date-value" style={{ color: order.delivery_date ? '#059669' : '#94a3b8' }} title={order.delivery_date || '—'}>
              {order.delivery_date || '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Quick Action Bar: View & Share PDF Job Sheet */}
      {canPrint && (
        <div className="order-card-quick-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="btn-order-pdf-quick-share"
            onClick={() => onViewJobSheet && onViewJobSheet(order)}
            title="Open PDF Slips & WhatsApp Sharing (Full & 1-6 Functions)"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
            <span>PDF स्लिप & WhatsApp शेयर</span>
          </button>
        </div>
      )}

      {/* Work Photos Section (2 Types: Work Ketlu Thayu & Kevu Karvanu Che) */}
      <div className="order-card-photos-container" onClick={(e) => e.stopPropagation()}>
        <div className="order-card-photos-grid">
          {photoSlots.map(({ type, title, subtitle, slotPhotos, badgeClass }) => {
            const latestSlotPhoto = slotPhotos.length > 0 ? slotPhotos[slotPhotos.length - 1] : null;
            const latestSlotDate = formatPhotoDate(latestSlotPhoto);
            const isSlotUploading = uploadingType === type;
            const isSlotSharing = sharingPhotoType === type;

            return (
              <div key={type} className="order-card-photo-slot">
                <div className={`photo-slot-header ${badgeClass}`}>
                  <span className="photo-slot-title">{title}</span>
                  <span className="photo-slot-subtitle">{subtitle}</span>
                </div>

                {slotPhotos.length > 0 && latestSlotPhoto ? (
                  <div className="order-card-photo-box">
                    {/* Latest Photo Preview Thumbnail */}
                    <div
                      className="order-card-latest-photo order-card-slot-thumb"
                      onClick={() => onViewPhotos && onViewPhotos(order, type)}
                      title={`Click to view all ${title} photos`}
                    >
                      <img
                        src={getPhotoFullUrl(latestSlotPhoto.url)}
                        alt={title}
                        className="latest-photo-img"
                        loading="lazy"
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          display: 'block',
                        }}
                      />
                      {isSlotUploading && (
                        <div className="slot-uploading-overlay">
                          <span className="mini-card-spinner" style={{ width: '20px', height: '20px', borderWidth: '3px' }}></span>
                          <span>Uploading...</span>
                        </div>
                      )}
                      <div
                        className="latest-photo-badge"
                        title={latestSlotDate ? `Latest photo: ${latestSlotDate}` : 'Latest Photo'}
                      >
                        <span className="live-dot"></span>
                        <span>{latestSlotDate || 'Latest'}</span>
                      </div>
                      <div className="photo-count-pill">
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                          <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                          <circle cx="8.5" cy="8.5" r="1.5" />
                          <polyline points="21 15 16 10 5 21" />
                        </svg>
                        <span>{slotPhotos.length}</span>
                      </div>
                    </div>

                    {/* Slot Actions: View, Share, Camera, Upload */}
                    <div className="order-card-photo-actions order-card-slot-actions">
                      <button
                        type="button"
                        className="btn-card-view-more"
                        onClick={() => onViewPhotos && onViewPhotos(order, type)}
                        title={`View ${title} photos`}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                        <span>View ({slotPhotos.length})</span>
                      </button>

                      {canPhotos && (
                        <button
                          type="button"
                          className="btn-card-share-photo"
                          onClick={(e) => handleShareLatestPhoto(e, latestSlotPhoto, type)}
                          disabled={isSlotSharing}
                          title="फोटो WhatsApp पर भेजें"
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3">
                            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                          </svg>
                          <span>{isSlotSharing ? '...' : 'Share'}</span>
                        </button>
                      )}

                      {canPhotos && (
                        <>
                          <button
                            type="button"
                            className="btn-card-camera"
                            onClick={(e) => handleCameraTrigger(e, type)}
                            disabled={isSlotUploading}
                            title={`Click ${title} photo from camera`}
                          >
                            {isSlotUploading ? (
                              <span className="mini-card-spinner"></span>
                            ) : (
                              <>
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                                  <circle cx="12" cy="13" r="4" />
                                </svg>
                                <span>Camera</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            className="btn-card-quick-upload"
                            onClick={(e) => handleGalleryTrigger(e, type)}
                            disabled={isSlotUploading}
                            title={`Upload ${title} photos from gallery`}
                          >
                            {isSlotUploading ? (
                              <span className="mini-card-spinner"></span>
                            ) : (
                              <>
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <line x1="12" y1="5" x2="12" y2="19" />
                                  <line x1="5" y1="12" x2="19" y2="12" />
                                </svg>
                                <span>Upload</span>
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ) : canPhotos ? (
                  <div className="order-card-empty-photo-box">
                    {isSlotUploading ? (
                      <div className="card-uploading-state">
                        <span className="mini-card-spinner"></span>
                        <span>Uploading...</span>
                      </div>
                    ) : (
                      <div className="card-photo-cta-wrapper card-photo-cta-compact">
                        <div className="card-empty-photo-actions">
                          <button
                            type="button"
                            className="btn-empty-camera"
                            onClick={(e) => handleCameraTrigger(e, type)}
                            title={`Open Camera for ${title}`}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                              <circle cx="12" cy="13" r="4" />
                            </svg>
                            <span>Camera</span>
                          </button>

                          <button
                            type="button"
                            className="btn-empty-upload"
                            onClick={(e) => handleGalleryTrigger(e, type)}
                            title={`Upload ${title} from Gallery`}
                          >
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6">
                              <line x1="12" y1="5" x2="12" y2="19" />
                              <line x1="5" y1="12" x2="19" y2="12" />
                            </svg>
                            <span>Upload</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="order-card-empty-readonly">
                    <span>No photos</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});

export default OrderCard;
