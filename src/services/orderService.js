import axiosInstance from '../api/axiosInstance';
import { ENDPOINTS } from '../api/endpoints';
import { compressImageFile } from '../utils/nativeCamera';
import { API_BASE_URL } from '../config/api.config';
import { getOrderBadgeSettings, saveOrderBadgeSettings } from '../utils/orderBadgeSettings';
import { getStoredDropdownOptions, saveDropdownOptions } from '../utils/orderDropdownSettings';

let cachedOrders = null;
let lastFetchTime = 0;
const CACHE_TTL_MS = 60000;
const listeners = new Set();

export const sortOrdersByEntryDate = (list) => {
  if (!Array.isArray(list)) return [];
  return [...list].sort((a, b) => {
    const dateA = a.entry_date || a.order_date || '9999-12-31';
    const dateB = b.entry_date || b.order_date || '9999-12-31';
    const cmp = String(dateA).localeCompare(String(dateB));
    if (cmp !== 0) return cmp;
    return (a.id || 0) - (b.id || 0);
  });
};

function notifyListeners() {
  if (cachedOrders) {
    listeners.forEach((callback) => {
      try {
        callback(cachedOrders);
      } catch (e) {
        console.error('Order listener error:', e);
      }
    });
  }
}

export const orderService = {
  subscribe(callback) {
    listeners.add(callback);
    if (cachedOrders) {
      callback(cachedOrders);
    }
    return () => listeners.delete(callback);
  },

  async getOrders(params = {}, { forceRefresh = false } = {}) {
    const isDefaultFetch = !params.search && (!params.status || params.status === 'all');
    const now = Date.now();

    if (isDefaultFetch && cachedOrders && !forceRefresh && now - lastFetchTime < CACHE_TTL_MS) {
      return { success: true, data: cachedOrders, fromCache: true };
    }

    try {
      const response = await axiosInstance.get(ENDPOINTS.ORDERS, { params });
      const data = response.data;

      if (isDefaultFetch && data && Array.isArray(data.data)) {
        cachedOrders = sortOrdersByEntryDate(data.data);
        lastFetchTime = Date.now();
        notifyListeners();
      }

      return data;
    } catch (err) {
      if (cachedOrders) {
        return { success: true, data: cachedOrders, fromCache: true };
      }
      throw err;
    }
  },

  getCachedOrders() {
    return cachedOrders || [];
  },

  async getOrderById(id) {
    const numId = Number(id);
    if (cachedOrders) {
      const found = cachedOrders.find((o) => o.id === numId);
      if (found) return { success: true, data: found };
    }
    const response = await axiosInstance.get(`${ENDPOINTS.ORDERS}/${id}`);
    return response.data;
  },

  async createOrder(orderData) {
    const response = await axiosInstance.post(ENDPOINTS.ORDERS, orderData);
    const newOrder = response.data?.data;

    if (newOrder && cachedOrders) {
      cachedOrders = sortOrdersByEntryDate([newOrder, ...cachedOrders]);
      notifyListeners();
    }

    return response.data;
  },

  async updateOrder(id, orderData) {
    const response = await axiosInstance.put(`${ENDPOINTS.ORDERS}/${id}`, orderData);
    const updated = response.data?.data;

    if (updated && cachedOrders) {
      cachedOrders = sortOrdersByEntryDate(cachedOrders.map((o) => (o.id === Number(id) ? updated : o)));
      notifyListeners();
    }

    return response.data;
  },

  async toggleTaskDone(id, { section, itemKey, done }) {
    // Optimistic update in cache for snappy 0ms UI feedback
    if (cachedOrders) {
      cachedOrders = cachedOrders.map((order) => {
        if (order.id !== Number(id)) return order;
        const copy = JSON.parse(JSON.stringify(order));
        if (section === 'finishing_work') {
          if (!copy.finishing_work) copy.finishing_work = {};
          if (!copy.finishing_work[itemKey]) copy.finishing_work[itemKey] = { value: '', boxes: ['', '', ''], done: false };
          copy.finishing_work[itemKey].done = done;
        } else {
          if (!copy[section]) copy[section] = { boxes: ['', '', ''], items: {} };
          if (!copy[section].items) copy[section].items = {};
          if (!copy[section].items[itemKey]) copy[section].items[itemKey] = { value: '', done: false };
          copy[section].items[itemKey].done = done;
        }
        return copy;
      });
      notifyListeners();
    }

    const response = await axiosInstance.patch(`${ENDPOINTS.ORDERS}/${id}/toggle-task`, {
      section,
      itemKey,
      done,
    });
    const updated = response.data?.data;

    if (updated && cachedOrders) {
      cachedOrders = cachedOrders.map((o) => (o.id === Number(id) ? updated : o));
      notifyListeners();
    }

    return response.data;
  },

  async updateWorkerDates(id, { section, itemKey = null, boxes }) {
    const normalizedBoxes = [
      String(boxes?.[0] || ''),
      String(boxes?.[1] || ''),
      String(boxes?.[2] || ''),
    ];

    if (cachedOrders) {
      cachedOrders = cachedOrders.map((order) => {
        if (order.id !== Number(id)) return order;
        const copy = JSON.parse(JSON.stringify(order));
        if (section === 'finishing_work') {
          if (!copy.finishing_work) copy.finishing_work = {};
          if (!copy.finishing_work[itemKey]) copy.finishing_work[itemKey] = { value: '', boxes: ['', '', ''], done: false };
          copy.finishing_work[itemKey].boxes = normalizedBoxes;
        } else {
          if (!copy[section]) copy[section] = { boxes: ['', '', ''], items: {} };
          copy[section].boxes = normalizedBoxes;
        }
        return copy;
      });
      notifyListeners();
    }

    const response = await axiosInstance.patch(`${ENDPOINTS.ORDERS}/${id}/worker-dates`, {
      section,
      itemKey,
      boxes: normalizedBoxes,
    });
    const updated = response.data?.data;

    if (updated && cachedOrders) {
      cachedOrders = cachedOrders.map((o) => (o.id === Number(id) ? updated : o));
      notifyListeners();
    }

    return response.data;
  },

  async getWorkerOptions() {
    const response = await axiosInstance.get(`${ENDPOINTS.ORDERS}/worker-options`);
    return response.data;
  },

  async deleteOrder(id) {
    const response = await axiosInstance.delete(`${ENDPOINTS.ORDERS}/${id}`);
    const numId = Number(id);

    if (cachedOrders) {
      cachedOrders = cachedOrders.filter((o) => o.id !== numId);
      notifyListeners();
    }

    return response.data;
  },

  async uploadPhotos(id, files, photoType = 'work_progress') {
    let rawList = [];
    if (Array.isArray(files)) {
      rawList = files;
    } else if (files instanceof FileList) {
      rawList = Array.from(files);
    } else if (files) {
      rawList = [files];
    }

    // High-speed client-side image compression: reduces 10MB camera photo to ~80-120KB in milliseconds!
    const compressedList = await Promise.all(
      rawList.map((file) => compressImageFile(file, 1024, 0.70))
    );

    const formData = new FormData();
    formData.append('photoType', photoType === 'reference_design' ? 'reference_design' : 'work_progress');
    compressedList.forEach((file) => formData.append('photos', file));

    const response = await axiosInstance.post(`${ENDPOINTS.ORDERS}/${id}/photos`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      timeout: 90000, // 90s timeout ensures mobile uploads never prematurely abort
    });

    const updated = response.data?.data;
    if (updated && cachedOrders) {
      cachedOrders = cachedOrders.map((o) => (o.id === Number(id) ? updated : o));
      notifyListeners();
    }

    return response.data;
  },

  async deletePhoto(id, photoId) {
    const response = await axiosInstance.delete(`${ENDPOINTS.ORDERS}/${id}/photos/${encodeURIComponent(photoId)}`);
    const updated = response.data?.data;

    if (updated && cachedOrders) {
      cachedOrders = cachedOrders.map((o) => (o.id === Number(id) ? updated : o));
      notifyListeners();
    }

    return response.data;
  },

  async deleteAllPhotos(id, photoType = null) {
    const response = await axiosInstance.delete(`${ENDPOINTS.ORDERS}/${id}/photos`, {
      params: photoType ? { photoType } : undefined,
    });
    const updated = response.data?.data;

    if (updated && cachedOrders) {
      cachedOrders = cachedOrders.map((o) => (o.id === Number(id) ? updated : o));
      notifyListeners();
    }

    return response.data;
  },

  /**
   * Fetch Order Alert color badge threshold settings from backend (falls back to local storage)
   */
  async getBadgeSettings() {
    try {
      const response = await axiosInstance.get(ENDPOINTS.ORDER_BADGE_SETTINGS);
      if (response.data && response.data.data) {
        saveOrderBadgeSettings(response.data.data);
        return response.data.data;
      }
    } catch (err) {
      console.warn('Could not fetch badge settings from backend, using local settings:', err.message);
    }
    return getOrderBadgeSettings();
  },

  /**
   * Save Order Alert color badge threshold settings to backend
   */
  async updateBadgeSettings(newSettings) {
    // 1. Instant local update for smooth immediate UI response
    const local = saveOrderBadgeSettings(newSettings);
    // 2. Persist to backend
    try {
      const response = await axiosInstance.put(ENDPOINTS.ORDER_BADGE_SETTINGS, newSettings);
      if (response.data && response.data.data) {
        return saveOrderBadgeSettings(response.data.data);
      }
    } catch (err) {
      console.error('Failed to sync badge settings to backend:', err);
    }
    return local;
  },

  /**
   * Fetch custom dropdown options from backend (falls back to local storage)
   */
  async getDropdownOptions() {
    try {
      const response = await axiosInstance.get(ENDPOINTS.ORDER_DROPDOWN_OPTIONS);
      if (response.data && response.data.data) {
        saveDropdownOptions(response.data.data);
        return response.data.data;
      }
    } catch (err) {
      console.warn('Could not fetch dropdown options from backend, using local cache:', err.message);
    }
    return getStoredDropdownOptions();
  },

  /**
   * Save custom dropdown options to backend & local storage
   */
  async updateDropdownOptions(options) {
    const local = saveDropdownOptions(options);
    try {
      const response = await axiosInstance.put(ENDPOINTS.ORDER_DROPDOWN_OPTIONS, options);
      if (response.data && response.data.data) {
        return saveDropdownOptions(response.data.data);
      }
    } catch (err) {
      console.error('Failed to sync dropdown options to backend:', err);
    }
    return local;
  },
};

export function getPhotoFullUrl(url) {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  const base = API_BASE_URL.replace(/\/api\/v1\/?$/, '');
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
}

export default orderService;

