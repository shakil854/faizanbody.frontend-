import axiosInstance from '../api/axiosInstance';
import { ENDPOINTS } from '../api/endpoints';
import { API_BASE_URL } from '../config/api.config';

let cachedItems = null;
let cachedCategories = null;
let lastItemsFetch = 0;
let lastCategoriesFetch = 0;
const CACHE_TTL_MS = 60000;

const itemListeners = new Set();
const categoryListeners = new Set();

function notifyItemListeners() {
  if (cachedItems) {
    itemListeners.forEach((callback) => {
      try {
        callback(cachedItems);
      } catch (e) {
        console.error('Stock item listener error:', e);
      }
    });
  }
}

function notifyCategoryListeners() {
  if (cachedCategories) {
    categoryListeners.forEach((callback) => {
      try {
        callback(cachedCategories);
      } catch (e) {
        console.error('Stock category listener error:', e);
      }
    });
  }
}

export const stockService = {
  /* ====================================================================
   * 🔔 Reactive Subscriptions
   * ==================================================================== */
  subscribeItems(callback) {
    itemListeners.add(callback);
    if (cachedItems) {
      callback(cachedItems);
    }
    return () => itemListeners.delete(callback);
  },

  subscribeCategories(callback) {
    categoryListeners.add(callback);
    if (cachedCategories) {
      callback(cachedCategories);
    }
    return () => categoryListeners.delete(callback);
  },

  /* ====================================================================
   * 🏷️ Categories
   * ==================================================================== */
  async getCategories({ forceRefresh = false } = {}) {
    const now = Date.now();
    if (cachedCategories && !forceRefresh && now - lastCategoriesFetch < CACHE_TTL_MS) {
      return { success: true, data: cachedCategories, fromCache: true };
    }

    try {
      const response = await axiosInstance.get(ENDPOINTS.STOCK_CATEGORIES);
      const data = response.data;
      if (data && Array.isArray(data.data)) {
        cachedCategories = data.data;
        lastCategoriesFetch = Date.now();
        notifyCategoryListeners();
      }
      return data;
    } catch (err) {
      if (cachedCategories) {
        return { success: true, data: cachedCategories, fromCache: true };
      }
      throw err;
    }
  },

  getCachedCategories() {
    return cachedCategories || [];
  },

  async createCategory(name) {
    const response = await axiosInstance.post(ENDPOINTS.STOCK_CATEGORIES, { name });
    const data = response.data;
    if (data && data.data) {
      if (!cachedCategories) cachedCategories = [];
      const exists = cachedCategories.some(
        (c) => c.name.toLowerCase() === data.data.name.toLowerCase()
      );
      if (!exists) {
        cachedCategories = [...cachedCategories, { ...data.data, item_count: 0 }].sort((a, b) =>
          a.name.localeCompare(b.name)
        );
        notifyCategoryListeners();
      }
    }
    return data;
  },

  async updateCategory(id, name) {
    const trimmed = (name || '').trim();
    const response = await axiosInstance.put(ENDPOINTS.STOCK_CATEGORY_UPDATE(id), { name: trimmed });
    const data = response.data;
    if (data && data.data) {
      const updatedCat = data.data;
      if (cachedCategories) {
        cachedCategories = cachedCategories.map((c) =>
          c.id === id ? { ...c, name: updatedCat.name } : c
        ).sort((a, b) => a.name.localeCompare(b.name));
        notifyCategoryListeners();
      }
      if (cachedItems) {
        cachedItems = cachedItems.map((i) =>
          i.category_id === id || (updatedCat.old_name && i.category_name === updatedCat.old_name)
            ? { ...i, category_name: updatedCat.name }
            : i
        );
        notifyItemListeners();
      }
    }
    return data;
  },

  async deleteCategory(id) {
    const response = await axiosInstance.delete(ENDPOINTS.STOCK_CATEGORY_DELETE(id));
    if (cachedCategories) {
      cachedCategories = cachedCategories.filter((c) => c.id !== id);
      notifyCategoryListeners();
    }
    return response.data;
  },

  /* ====================================================================
   * 📦 Stock Items
   * ==================================================================== */
  async getItems(params = {}, { forceRefresh = false } = {}) {
    const isDefaultFetch = !params.search && (!params.category || params.category === 'all') && !params.lowStockOnly;
    const now = Date.now();

    if (isDefaultFetch && cachedItems && !forceRefresh && now - lastItemsFetch < CACHE_TTL_MS) {
      return { success: true, data: cachedItems, fromCache: true };
    }

    try {
      const response = await axiosInstance.get(ENDPOINTS.STOCK_ITEMS, { params });
      const data = response.data;

      if (isDefaultFetch && data && Array.isArray(data.data)) {
        cachedItems = data.data;
        lastItemsFetch = Date.now();
        notifyItemListeners();
      }

      return data;
    } catch (err) {
      if (cachedItems) {
        return { success: true, data: cachedItems, fromCache: true };
      }
      throw err;
    }
  },

  getCachedItems() {
    return cachedItems || [];
  },

  async getItemById(id) {
    const response = await axiosInstance.get(ENDPOINTS.STOCK_ITEM_DETAIL(id));
    return response.data;
  },

  async createItem(itemData) {
    const response = await axiosInstance.post(ENDPOINTS.STOCK_ITEMS, itemData);
    const data = response.data;

    if (data && data.data) {
      if (!cachedItems) cachedItems = [];
      cachedItems = [data.data, ...cachedItems];
      notifyItemListeners();
      // Re-fetch categories silently to update category counts
      this.getCategories({ forceRefresh: true }).catch(() => {});
    }

    return data;
  },

  async updateItem(id, itemData) {
    const response = await axiosInstance.put(ENDPOINTS.STOCK_ITEM_DETAIL(id), itemData);
    const data = response.data;

    if (data && data.data && cachedItems) {
      cachedItems = cachedItems.map((i) => (i.id === id ? data.data : i));
      notifyItemListeners();
      this.getCategories({ forceRefresh: true }).catch(() => {});
    }

    return data;
  },

  async deleteItem(id) {
    const response = await axiosInstance.delete(ENDPOINTS.STOCK_ITEM_DETAIL(id));

    if (cachedItems) {
      cachedItems = cachedItems.filter((i) => i.id !== id);
      notifyItemListeners();
      this.getCategories({ forceRefresh: true }).catch(() => {});
    }

    return response.data;
  },

  /* ====================================================================
   * 🔄 Stock Adjustment (IN / OUT) & History
   * ==================================================================== */
  async adjustStock(
    id,
    {
      type,
      quantity,
      date,
      reference_note,
      worker_id = null,
      worker_name = null,
      order_id = null,
      order_no = null,
      truck_chassis_no = null,
    }
  ) {
    const response = await axiosInstance.post(ENDPOINTS.STOCK_ITEM_ADJUST(id), {
      type,
      quantity,
      date,
      reference_note,
      worker_id,
      worker_name,
      order_id,
      order_no,
      truck_chassis_no,
    });
    const data = response.data;

    if (data && data.data && cachedItems) {
      cachedItems = cachedItems.map((i) => (i.id === id ? data.data : i));
      notifyItemListeners();
    }

    return data;
  },

  async getUsageAnalytics(params = {}) {
    const response = await axiosInstance.get(ENDPOINTS.STOCK_USAGE, { params });
    return response.data;
  },

  async getIssueOptions() {
    const response = await axiosInstance.get(ENDPOINTS.STOCK_ISSUE_OPTIONS);
    return response.data;
  },

  async saveWorkerRating(workerId, rating, note = '') {
    const response = await axiosInstance.post(ENDPOINTS.STOCK_WORKER_RATING, {
      worker_id: workerId,
      rating,
      note,
    });
    return response.data;
  },

  async getItemTransactions(id) {
    const response = await axiosInstance.get(ENDPOINTS.STOCK_ITEM_TRANSACTIONS(id));
    return response.data;
  },

  async getAllTransactions(limit = 50) {
    const response = await axiosInstance.get(ENDPOINTS.STOCK_TRANSACTIONS, {
      params: { limit },
    });
    return response.data;
  },

  async getSummary() {
    const response = await axiosInstance.get(ENDPOINTS.STOCK_SUMMARY);
    return response.data;
  },

  async getDirectSellAccounts() {
    const response = await axiosInstance.get(ENDPOINTS.STOCK_DIRECT_SELL_ACCOUNTS);
    return response.data;
  },

  async directSell(payload) {
    const response = await axiosInstance.post(ENDPOINTS.STOCK_DIRECT_SELL, payload);
    const data = response.data;

    if (data?.data?.updated_items && Array.isArray(data.data.updated_items) && cachedItems) {
      const updatedMap = new Map(data.data.updated_items.map((u) => [u.id, u]));
      cachedItems = cachedItems.map((i) => updatedMap.get(i.id) || i);
      notifyItemListeners();
    }

    return data;
  },

  async getDirectSellHistory() {
    const response = await axiosInstance.get(ENDPOINTS.STOCK_DIRECT_SELL_HISTORY);
    return response.data;
  },

  async returnDirectSell(id) {
    const response = await axiosInstance.delete(ENDPOINTS.STOCK_DIRECT_SELL_RETURN(id));
    const data = response.data;

    if (data?.data?.updated_items && Array.isArray(data.data.updated_items) && cachedItems) {
      const updatedMap = new Map(data.data.updated_items.map((u) => [u.id, u]));
      cachedItems = cachedItems.map((i) => updatedMap.get(i.id) || i);
      notifyItemListeners();
    }

    return data;
  },

  async uploadItemPhoto(file, itemId = 'common') {
    const formData = new FormData();
    formData.append('photo', file);
    formData.append('itemId', String(itemId));
    const response = await axiosInstance.post(ENDPOINTS.STOCK_UPLOAD_PHOTO, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data?.data;
  },
};

export function getStockPhotoUrl(url) {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  const base = API_BASE_URL.replace(/\/api\/v1\/?$/, '');
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
}

export default stockService;
